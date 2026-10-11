// Entry: the same binary is the desktop app or, with --replix-render, the
// headless render CLI the skill calls (see ARCHITECTURE.md).
import { isRenderMode, runRenderCli } from "./render/cli";
import { startApp } from "./app";

if (isRenderMode(process.argv)) void runRenderCli(process.argv);
else startApp();
