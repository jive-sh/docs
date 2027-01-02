// @ts-check
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
import mermaid from "astro-mermaid";
import { tableLabels } from "./src/markdown/table-labels";

export default defineConfig({
  site: "https://docs.jive.sh",
  integrations: [
    mermaid(),
    tableLabels(),
    starlight({
      title: "Jive",
      logo: { light: "./src/assets/jive-mark-light.svg", dark: "./src/assets/jive-mark-dark.svg" },
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/jive-sh" }],
      components: { Header: "./src/components/Header.astro" },
      customCss: ["./src/styles/custom.css"],
      sidebar: [
        { label: "Start here", items: ["introduction"] },
        { label: "Organizations & Teams", slug: "organizations" },
        { label: "API reference", slug: "reference" },
        {
          label: "Packages",
          items: ["packages/names", "packages/index-api", { label: "Abstractions", slug: "packages/abstracts" }, "packages/cicd"],
        },
        {
          label: "Resources",
          items: ["resources/providers", "resources/connect", "resources/webhooks", "resources/provision", "resources/credentials"],
        },
        {
          label: "Server",
          items: ["server/sessions", "server/functions"],
        },
        { label: "Workflows", slug: "workflows" },
        { label: "CLI", slug: "cli" },
      ],
    }),
  ],
});
