import AppKit
import CoreImage
import ImageIO
import PDFKit
import UniformTypeIdentifiers

let dir = CommandLine.arguments[1]
func png(_ name: String, _ img: CGImage) {
    let d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: "\(dir)/\(name)") as CFURL, (name.hasSuffix(".jpg") ? UTType.jpeg : UTType.png).identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(d, img, nil); CGImageDestinationFinalize(d)
}
func draw(_ lines: [String], w: Int = 1200, h: Int = 900, size: CGFloat = 34, bg: NSColor = .white, fg: NSColor = .black) -> CGImage {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    bg.setFill(); NSRect(x: 0, y: 0, width: w, height: h).fill()
    var y = CGFloat(h) - 80
    for l in lines { (l as NSString).draw(at: NSPoint(x: 60, y: y), withAttributes: [.font: NSFont.systemFont(ofSize: size), .foregroundColor: fg]); y -= size * 1.6 }
    NSGraphicsContext.restoreGraphicsState()
    return rep.cgImage!
}
let invoice = ["TAX INVOICE  Flipkart Internet Pvt Ltd", "Order ID: OD43281907112", "Invoice No: FAAB2X1234 Date: 14-04-2026",
               "Samsung 43\" Crystal 4K UHD TV  Qty 1", "Serial No: 0B7H3CAW901234X", "Total: Rs. 27,990.00", "Warranty: 1 year from date of purchase"]
let clean = draw(invoice)
png("invoice-clean.png", clean)
// Dark, low-contrast, small, blurred phone photo
var ci = CIImage(cgImage: clean).applyingFilter("CIGaussianBlur", parameters: [kCIInputRadiusKey: 1.6])
ci = ci.applyingFilter("CIColorControls", parameters: [kCIInputBrightnessKey: -0.45, kCIInputContrastKey: 0.45])
ci = ci.transformed(by: CGAffineTransform(scaleX: 0.5, y: 0.5)).cropped(to: CGRect(x: 0, y: 0, width: 600, height: 450))
let ctx = CIContext()
png("invoice-dark-blurry.jpg", ctx.createCGImage(ci, from: ci.extent)!)
// Sideways phone photo: pixels rotated, EXIF orientation 6 says "rotate right to view"
let rot = CIImage(cgImage: clean).oriented(.left)
let rotImg = ctx.createCGImage(rot, from: rot.extent)!
let d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: "\(dir)/invoice-sideways.jpg") as CFURL, UTType.jpeg.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(d, rotImg, [kCGImagePropertyOrientation: 6] as CFDictionary); CGImageDestinationFinalize(d)
// Hindi invoice
png("invoice-hindi.png", draw(["कर चालान", "ऑर्डर संख्या: OD99887766", "उत्पाद: वॉशिंग मशीन", "कुल राशि: ₹ 18,500", "वारंटी: दो वर्ष"]))
// Screenshot of an order page with a refund status
png("screenshot-refund.png", draw(["Your refund of ₹2,499 is on its way", "Refund ID: RF-55120-ZX", "Expected by 3 May 2026", "Return picked up on 21 April 2026"], w: 1170, h: 700, size: 40, bg: NSColor(white: 0.97, alpha: 1)))
// Damaged product: no text, a cracked screen drawn
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 1600, pixelsHigh: 1200, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
NSColor(white: 0.85, alpha: 1).setFill(); NSRect(x: 0, y: 0, width: 1600, height: 1200).fill()
NSColor.black.setFill(); NSRect(x: 200, y: 200, width: 1200, height: 750).fill()
NSColor.white.setStroke(); let p = NSBezierPath(); p.lineWidth = 3
for (a, b) in [((420, 760), (700, 520)), ((700, 520), (980, 690)), ((700, 520), (640, 260)), ((700, 520), (520, 400)), ((980, 690), (1300, 820))] { p.move(to: NSPoint(x: a.0, y: a.1)); p.line(to: NSPoint(x: b.0, y: b.1)) }
p.stroke(); NSGraphicsContext.restoreGraphicsState()
png("damaged-tv.png", rep.cgImage!)
// PDFs: text layer, scanned (image only), mixed
func pdf(_ name: String, pages: [(String?, CGImage?)]) {
    let url = URL(fileURLWithPath: "\(dir)/\(name)") as CFURL
    var box = CGRect(x: 0, y: 0, width: 595, height: 842)
    let c = CGContext(url, mediaBox: &box, nil)!
    for (text, img) in pages {
        c.beginPDFPage(nil)
        if let t = text {
            let gc = NSGraphicsContext(cgContext: c, flipped: false); NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = gc
            var y: CGFloat = 780; for l in t.split(separator: "\n") { (String(l) as NSString).draw(at: NSPoint(x: 50, y: y), withAttributes: [.font: NSFont.systemFont(ofSize: 13)]); y -= 22 }
            NSGraphicsContext.restoreGraphicsState()
        }
        if let i = img { c.draw(i, in: CGRect(x: 30, y: 300, width: 535, height: 400)) }
        c.endPDFPage()
    }
    c.closePDF()
}
pdf("invoice-text.pdf", pages: [(invoice.joined(separator: "\n"), nil)])
pdf("invoice-scanned.pdf", pages: [(nil, clean)])
pdf("mixed.pdf", pages: [("Page one: complaint letter to Samsung customer care about the TV.\nReference 8812-SS. Please arrange a technician visit.", nil), (nil, clean)])
print("ok")
