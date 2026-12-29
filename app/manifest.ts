import type { MetadataRoute } from "next";

/** Lets a phone or computer install Prism as an app. `/` sends a signed-in person on to their own home. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Prism",
    short_name: "Prism",
    description: "Campus placements, with proof for every match.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0b0d14",
    theme_color: "#0b0d14",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      // Android cuts this one into its own shape, so the mark stays inside the safe middle.
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
