import { ImageResponse } from "next/og";

export const alt = "LOCKSTEP: the phone is the collateral. Now investors can check it.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Link preview: the lock ladder and the one-line pitch on the story page's night colours. */
export default function OpengraphImage() {
  const bars = [
    { h: 70, c: "#4fd1a1" },
    { h: 120, c: "#7f8a2e" },
    { h: 170, c: "#c2510c" },
    { h: 220, c: "#b42318" },
  ];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#0f1d19", padding: 72, color: "white", fontFamily: "Georgia, serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1 }}>
          <div style={{ fontSize: 28, letterSpacing: 4, fontFamily: "sans-serif", fontWeight: 700 }}>LOCKSTEP</div>
          <div style={{ fontSize: 66, lineHeight: 1.08, maxWidth: 760 }}>The phone is the collateral. Now investors can check it.</div>
          <div style={{ fontSize: 26, color: "rgba(255,255,255,0.65)", fontFamily: "sans-serif" }}>
            Hardware-signed heartbeats, a lock decided by contract, live on Avalanche.
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 18, paddingBottom: 8 }}>
          {bars.map((b) => (
            <div key={b.c} style={{ width: 44, height: b.h, background: b.c, borderRadius: 10 }} />
          ))}
        </div>
      </div>
    ),
    size,
  );
}
