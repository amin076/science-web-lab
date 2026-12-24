// Opt-in per build or per document. Never persist a classroom flag in a shared
// device's storage. An internal navigation that drops the query cannot undo it.
const privateBuild = import.meta.env?.VITE_ESBIKO_PRIVATE_LAB === "1";
const requested = () => typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).getAll("labPrivate").includes("1");

let privateDocument = privateBuild || requested();

export function isPrivateLab() {
  if (!privateDocument && requested()) privateDocument = true;
  return privateDocument;
}
