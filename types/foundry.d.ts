import type { BabeleLike } from "./guard.d.ts";

declare module "fvtt-types/configuration" {
  namespace Hooks {
    interface HookConfig {
      "babele.init": (babele: BabeleLike) => void;
    }
  }
}
