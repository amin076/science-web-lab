import { isPrivateLab } from "../platform/lab/private.js";
import Clarity from "@microsoft/clarity";

const clarityProjectId = "wub3r9y3je";

export const initClarity = () => {
  if (isPrivateLab()) return;
  if (["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname) || navigator.webdriver) return;
  Clarity.init(clarityProjectId);

  console.log("Microsoft Clarity initialized");
};
