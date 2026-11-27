import { installGuard } from "./guard.mjs";

Hooks.on("babele.init", babele => {
  if (!game.modules.get("dnd-simplified-chinese-babele-patch")?.active) return;
  installGuard(babele);
});
