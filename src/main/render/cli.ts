// OWNER: render engine agent. Headless render CLI: `<electron> <app> --replix-render <cmd> …`.
export const isRenderMode = (argv: string[]) => argv.includes("--replix-render");

export async function runRenderCli(argv: string[]): Promise<void> {
  void argv;
  throw new Error("render CLI not implemented yet");
}
