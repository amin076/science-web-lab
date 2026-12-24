import {App, PostMessageTransport} from "@modelcontextprotocol/ext-apps";
import {createSpringPanel} from "./springPanel.client.mjs";
let host=null;
export function connectToHost(render) {
  const app = new App({name:"Esbiko Science Lab",version:"1.1.0"});
  app.ontoolresult = result => render(result.structuredContent);
  app.connect(new PostMessageTransport(window.parent, window.parent)).then(()=>{
    host=app;
    window.dispatchEvent(new Event("esbiko-host-ready"));
  }).catch(()=>{
    if(!window.openai?.toolOutput) document.getElementById("status").textContent=
      "Cannot reach the chat host. Reopen the panel to reconnect.";
  });
}
async function call(name,args) {
  const response=host ? await host.callServerTool({name,arguments:args}) : await window.openai.callTool(name,args);
  if(response?.isError || !response?.structuredContent) throw Error("Session request failed");
  return response.structuredContent;
}
export function mountSpring(data) {
  return createSpringPanel(data,call,()=>!!(host || window.openai?.callTool));
}
