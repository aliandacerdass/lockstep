import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { fuji, RPC_URL } from "./chain";

export const wagmiConfig = createConfig({
  chains: [fuji],
  connectors: [injected()],
  transports: { [fuji.id]: http(RPC_URL) },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
