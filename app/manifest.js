export default function manifest() {
  return {
    name: "Mug Face",
    short_name: "Mug Face",
    description: "Rate restaurants with your friends, out of three mugs.",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f4ee",
    theme_color: "#f6f4ee",
    share_target: { action: "/", method: "GET", params: { title: "title", text: "text", url: "url" } },
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
