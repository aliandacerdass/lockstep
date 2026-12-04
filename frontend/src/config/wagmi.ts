import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { chains, moneyChain } from "./chain";

export const wagmiConfig = createConfig({
  chains: [moneyChain],
  connectors: [injected()],
  transports: { [moneyChain.id]: http(chains.money.rpcUrl) },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
