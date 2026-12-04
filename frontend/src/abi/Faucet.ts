// Minimal ABI of the organisers' Fuji test-token faucet (0x68Eb…b539), from its deployed bytecode selectors.
export const faucetAbi = [
  { type: "function", name: "claim", stateMutability: "nonpayable", inputs: [], outputs: [] },
  {
    type: "function",
    name: "nextClaimAt",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  { type: "function", name: "cooldown", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "uint256" }] },
] as const;
