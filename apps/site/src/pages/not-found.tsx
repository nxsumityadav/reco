import { Sky } from "@/components/ui";

export function NotFound() {
  return (
    <section className="relative overflow-hidden pt-[76px]">
      <Sky />
      <div className="relative mx-auto grid max-w-xl justify-items-center px-5 py-32 text-center sm:px-8">
        <p className="eyebrow">404</p>
        <h1 className="display mt-5 text-[44px] sm:text-[64px]">This page went missing</h1>
        <p className="mt-5 text-[17px] text-ink-soft">Unlike your refund, we can't chase this one.</p>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <a href="/" className="btn btn-dark">
            Go home
          </a>
          <a href="/use-cases" className="btn btn-light">
            See use cases
          </a>
        </div>
      </div>
    </section>
  );
}
