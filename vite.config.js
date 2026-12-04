import { defineConfig } from "vite";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

// After the regular build, write /calls/index.html — the same app, with its
// own manifest and a forced #calls landing, so Amy can install it as a
// home-screen app. The today board at / stays unchanged.
function callsPwa() {
  return {
    name: "calls-pwa",
    closeBundle() {
      const dist = join(root, "dist");
      const src = join(dist, "index.html");
      if (!existsSync(src)) return;
      let html = readFileSync(src, "utf8");
      html = html.replaceAll('href="./favicon', 'href="../favicon');
      html = html.replaceAll('href="./icons/', 'href="../icons/');
      html = html.replaceAll('src="./assets/', 'src="../assets/');
      html = html.replace(/<title>[^<]*<\/title>/, "<title>Call List</title>");
      html = html.replace(
        /<link rel="apple-touch-icon"[^>]*>/,
        '<link rel="apple-touch-icon" href="../icons/calls-180.png?v=9" />'
      );
      html = html.replace(
        /<link rel="manifest"[^>]*>/,
        '<link rel="manifest" href="./manifest.webmanifest?v=9" />'
      );
      if (!html.includes("apple-mobile-web-app-capable")) {
        html = html.replace(
          /<meta name="theme-color"[^>]*>/,
          [
            '$&',
            '  <meta name="mobile-web-app-capable" content="yes" />',
            '  <meta name="apple-mobile-web-app-capable" content="yes" />',
            '  <meta name="apple-mobile-web-app-title" content="Calls" />',
            '  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
          ].join("\n")
        );
      }
      const boot =
        '<script>if(!/^#calls/i.test(location.hash))location.replace(location.pathname+location.search+"#calls");</script>';
      html = html.replace("</title>", "</title>\n  " + boot);
      html = html.replace('<html lang="en">', '<html lang="en" data-root="../">');
      mkdirSync(join(dist, "calls"), { recursive: true });
      writeFileSync(join(dist, "calls", "index.html"), html);
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [callsPwa()],
  define: {
    // Shown in the footer so it's always obvious which build is loaded.
    __BUILD_ID__: JSON.stringify(
      new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC"
    ),
  },
});
