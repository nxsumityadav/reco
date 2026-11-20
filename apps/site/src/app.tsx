import { useEffect } from "react";
import { Shell } from "@/components/shell";
import { resolveRoute } from "@/routes";

export function App({ path }: { path: string }) {
  const route = resolveRoute(path);
  // Prerendered pages already have their head; this keeps dev and 404s right.
  useEffect(() => {
    if (document.title !== route.title) document.title = route.title;
  }, [route]);
  return <Shell>{route.render()}</Shell>;
}
