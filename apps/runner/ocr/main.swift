// reco-ocr: reads text from images and PDFs on this Mac with Apple's Vision framework. Free, offline,
// and it reads English, Hindi and Marathi (Devanagari). Called by the runner; nothing leaves the Mac.
//
//   reco-ocr read <file>                    → JSON {pages:[{text, confidence, ocr}], width, height}
//   reco-ocr jpeg <file> <out.jpg> <maxPx>  → a JPEG copy, upright and at most maxPx on its long side
//                                             (for vision models; also turns HEIC into JPEG)
//
// Images: EXIF orientation is honoured, so sideways phone photos read correctly. Small or dark
// images are upscaled and contrast-boosted for a second pass when the first pass reads little.
// PDFs: each page's own text layer is used when it has one; scanned pages are rendered and read.

import CoreImage
import Foundation
import ImageIO
import PDFKit
import UniformTypeIdentifiers
import Vision

struct Page: Encodable { let text: String; let confidence: Double; let ocr: Bool }
struct Result: Encodable { var pages: [Page] = []; var width = 0; var height = 0; var error: String? }

let languages = (ProcessInfo.processInfo.environment["RECO_OCR_LANGS"] ?? "en-US,hi-IN,mr-IN").split(separator: ",").map(String.init)
let maxPdfPages = 40

func emit(_ r: Result) -> Never {
    let enc = JSONEncoder()
    FileHandle.standardOutput.write((try? enc.encode(r)) ?? Data("{\"pages\":[],\"error\":\"encode\"}".utf8))
    exit(r.error == nil ? 0 : 1)
}

/// Reads one image. Returns the text in reading order and the mean confidence (0–1).
func recognize(_ image: CGImage, orientation: CGImagePropertyOrientation = .up) -> (String, Double) {
    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .accurate
    req.usesLanguageCorrection = true
    req.recognitionLanguages = languages
    if #available(macOS 13.0, *) { req.automaticallyDetectsLanguage = true }
    req.minimumTextHeight = 0.008
    let handler = VNImageRequestHandler(cgImage: image, orientation: orientation, options: [:])
    do { try handler.perform([req]) } catch { return ("", 0) }
    let obs = (req.results ?? []).compactMap { o -> (CGRect, String, Float)? in
        guard let c = o.topCandidates(1).first else { return nil }
        return (o.boundingBox, c.string, c.confidence)
    }
    guard !obs.isEmpty else { return ("", 0) }
    // Group into lines by vertical position (Vision's origin is bottom-left), then left to right.
    let sorted = obs.sorted { a, b in
        let dy = a.0.midY - b.0.midY
        if abs(dy) > min(a.0.height, b.0.height) * 0.5 { return dy > 0 }
        return a.0.minX < b.0.minX
    }
    var lines: [[(CGRect, String, Float)]] = []
    for o in sorted {
        if let last = lines.last?.last, abs(last.0.midY - o.0.midY) <= min(last.0.height, o.0.height) * 0.5 {
            lines[lines.count - 1].append(o)
        } else {
            lines.append([o])
        }
    }
    let text = lines.map { $0.map { $0.1 }.joined(separator: "  ") }.joined(separator: "\n")
    let conf = obs.reduce(0.0) { $0 + Double($1.2) } / Double(obs.count)
    return (text, conf)
}

/// A brighter, sharper, larger copy for a second try on poor photos.
func enhanced(_ image: CGImage) -> CGImage? {
    let ctx = CIContext()
    var ci = CIImage(cgImage: image)
    let longSide = max(ci.extent.width, ci.extent.height)
    if longSide < 2000 {
        let s = 2000 / longSide
        ci = ci.transformed(by: CGAffineTransform(scaleX: s, y: s))
    }
    ci = ci.applyingFilter("CIColorControls", parameters: [kCIInputSaturationKey: 0, kCIInputContrastKey: 1.35, kCIInputBrightnessKey: 0.05])
    ci = ci.applyingFilter("CIHighlightShadowAdjust", parameters: ["inputShadowAmount": 0.8])
    ci = ci.applyingFilter("CISharpenLuminance", parameters: [kCIInputSharpnessKey: 0.6])
    return ctx.createCGImage(ci, from: ci.extent)
}

func loadImage(_ url: URL) -> (CGImage, CGImagePropertyOrientation)? {
    guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
          let img = CGImageSourceCreateImageAtIndex(src, 0, [kCGImageSourceShouldAllowFloat: false] as CFDictionary) else { return nil }
    let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any]
    let raw = (props?[kCGImagePropertyOrientation] as? UInt32) ?? 1
    return (img, CGImagePropertyOrientation(rawValue: raw) ?? .up)
}

func readImage(_ url: URL) -> Result {
    guard let (img, orient) = loadImage(url) else { return Result(error: "Couldn't open this image") }
    var r = Result(width: img.width, height: img.height)
    var (text, conf) = recognize(img, orientation: orient)
    // Poor first pass (little text or low confidence): try an enhanced copy, keep the better read.
    if text.count < 40 || conf < 0.6, let better = enhanced(img) {
        let (t2, c2) = recognize(better, orientation: orient)
        if t2.count > text.count + 10 || (c2 > conf + 0.1 && t2.count >= text.count / 2) { text = t2; conf = c2 }
    }
    r.pages = [Page(text: text, confidence: conf, ocr: true)]
    return r
}

func render(_ page: PDFPage, scale: CGFloat) -> CGImage? {
    let box = page.bounds(for: .mediaBox)
    let w = Int(box.width * scale), h = Int(box.height * scale)
    guard w > 0, h > 0, w * h < 60_000_000,
          let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
    ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
    ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
    ctx.scaleBy(x: scale, y: scale)
    ctx.translateBy(x: -box.minX, y: -box.minY)
    page.draw(with: .mediaBox, to: ctx)
    return ctx.makeImage()
}

func readPdf(_ url: URL) -> Result {
    guard let doc = PDFDocument(url: url) else { return Result(error: "Couldn't open this PDF") }
    if doc.isLocked && !doc.unlock(withPassword: "") { return Result(error: "This PDF is password-protected") }
    var r = Result()
    let n = min(doc.pageCount, maxPdfPages)
    for i in 0..<n {
        guard let page = doc.page(at: i) else { continue }
        let layer = (page.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        // A real text layer: use it. Little or none: it's a scan, so read the rendered page.
        if layer.count >= 40 {
            r.pages.append(Page(text: layer, confidence: 1, ocr: false))
        } else if let img = render(page, scale: 2.5) {
            var (t, c) = recognize(img)
            if t.count < 40 || c < 0.6, let better = enhanced(img) {
                let (t2, c2) = recognize(better)
                if t2.count > t.count + 10 { t = t2; c = c2 }
            }
            r.pages.append(Page(text: t.isEmpty ? layer : t, confidence: c, ocr: true))
        }
    }
    if doc.pageCount > n { r.error = nil; r.pages.append(Page(text: "(\(doc.pageCount - n) more pages not read)", confidence: 1, ocr: false)) }
    return r
}

/// Upright JPEG, long side ≤ maxPx. Handles HEIC, PNG, WebP, TIFF; PDFs give their first page.
func toJpeg(_ input: URL, _ output: URL, _ maxPx: Int) -> Bool {
    var image: CGImage?
    if input.pathExtension.lowercased() == "pdf" {
        if let doc = PDFDocument(url: input), let page = doc.page(at: 0) { image = render(page, scale: 2) }
    } else if let src = CGImageSourceCreateWithURL(input as CFURL, nil) {
        let opts: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true, // applies EXIF orientation
            kCGImageSourceThumbnailMaxPixelSize: maxPx,
        ]
        image = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary)
    }
    guard let img = image,
          let dest = CGImageDestinationCreateWithURL(output as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { return false }
    CGImageDestinationAddImage(dest, img, [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary)
    return CGImageDestinationFinalize(dest)
}

let args = CommandLine.arguments
guard args.count >= 3 else { emit(Result(error: "usage: reco-ocr read <file> | jpeg <file> <out> <maxPx>")) }
let url = URL(fileURLWithPath: args[2])
switch args[1] {
case "read":
    let isPdf = url.pathExtension.lowercased() == "pdf"
        || ((try? FileHandle(forReadingFrom: url).readData(ofLength: 5)).map { String(decoding: $0, as: UTF8.self) == "%PDF-" } ?? false)
    emit(isPdf ? readPdf(url) : readImage(url))
case "jpeg":
    guard args.count >= 5, let max = Int(args[4]) else { emit(Result(error: "usage: reco-ocr jpeg <file> <out> <maxPx>")) }
    emit(toJpeg(url, URL(fileURLWithPath: args[3]), max) ? Result() : Result(error: "Couldn't convert this image"))
default:
    emit(Result(error: "unknown command"))
}
