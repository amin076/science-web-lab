import {App, PostMessageTransport} from "@modelcontextprotocol/ext-apps";

export function connectToHost(render) {
  const app = new App({name: "Esbiko Science Lab", version: "1.0.0"});
  app.ontoolresult = (result) => render(result.structuredContent);

  app.connect(new PostMessageTransport(window.parent, window.parent)).catch((error) => {
    console.error("Esbiko simulation panel could not connect to the MCP host.", error);
  });
}
