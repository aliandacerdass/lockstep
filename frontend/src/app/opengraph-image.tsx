import { ImageResponse } from "next/og";

export const alt = "LOCKSTEP: the phone is the collateral. Now investors can check it.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Link preview: the red mark on black and the one-line pitch. */
export default function OpengraphImage() {
  const red = "#e3100f";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#0c0c0c", padding: 72, color: "white", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1 }}>
          <div style={{ fontSize: 30, letterSpacing: 3, fontWeight: 800 }}>LOCKSTEP</div>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 60, lineHeight: 1.05, fontWeight: 800, letterSpacing: -2 }}>
            <span>The phone is the collateral.</span>
            <span style={{ color: "#bdbdb8" }}>Now investors can check it.</span>
          </div>
          <div style={{ fontSize: 26, color: "rgba(255,255,255,0.6)" }}>Hardware-signed heartbeats, a lock decided by contract, on Avalanche</div>
        </div>
        <svg width="250" height="420" viewBox="600 340 730 1230" style={{ alignSelf: "center" }}>
          <g fill={red} stroke={red} strokeWidth="22" strokeLinejoin="round">
            <path d="M965 364 L1254 534 L965 712 L676 534 Z" />
            <path fillRule="evenodd" d="M622 628 L932 808 L932 1030 L622 852 Z M815 812 a30 45 0 1 0 0.1 0 Z" />
            <path fillRule="evenodd" d="M1309 628 L999 808 L999 1030 L1309 852 Z M1116 812 a30 45 0 1 0 0.1 0 Z" />
          </g>
          <g stroke={red} strokeWidth="83" strokeLinecap="round">
            <path d="M713 1042 V1350" />
            <path d="M871 1132 V1508" />
            <path d="M1037 1132 V1402" />
            <path d="M1203 1035 V1290" />
          </g>
        </svg>
      </div>
    ),
    size,
  );
}
