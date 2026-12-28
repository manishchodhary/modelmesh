import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import type { CircuitBreakerSnapshot } from "@shared/types/gateway";

export type SimulationScenario = "success" | "failover" | "circuit_open";

interface RoutingFlowMockupProps {
  openaiBreaker?: CircuitBreakerSnapshot;
  geminiBreaker?: CircuitBreakerSnapshot;
  externalTrigger?: { id: number; scenario: SimulationScenario } | null;
}

interface FlowCaption {
  step: string;
  detail: string;
}

export function RoutingFlowMockup({
  openaiBreaker,
  geminiBreaker,
  externalTrigger,
}: RoutingFlowMockupProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const packetRef = useRef<SVGGElement | null>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);
  const [scenario, setScenario] = useState<SimulationScenario>("failover");
  const [caption, setCaption] = useState<FlowCaption>({
    step: "Idle",
    detail: "Select a path to watch the packet traverse ModelMesh.",
  });

  const runSimulation = useCallback((next: SimulationScenario) => {
    setScenario(next);
    const svg = svgRef.current;
    const pkt = packetRef.current;
    if (!svg || !pkt) return;

    tlRef.current?.kill();
    const dot = pkt.querySelector("[data-dot]");
    const halo = pkt.querySelector("[data-halo]");
    const nodeClient = svg.querySelector("[data-node='client']");
    const nodeGuard = svg.querySelector("[data-node='guard']");
    const nodeOpenai = svg.querySelector("[data-node='openai']");
    const nodeGemini = svg.querySelector("[data-node='gemini']");
    const nodeResp = svg.querySelector("[data-node='response']");

    gsap.set([nodeClient, nodeGuard, nodeOpenai, nodeGemini, nodeResp], {
      scale: 1,
      transformOrigin: "center center",
    });

    const tl = gsap.timeline();
    tlRef.current = tl;

    const pulse = (el: Element | null) => {
      if (!el) return;
      tl.to(el, { scale: 1.045, duration: 0.16, ease: "power2.out" }).to(el, {
        scale: 1,
        duration: 0.28,
        ease: "power3.out",
      });
    };

    gsap.set(pkt, { x: 100, y: 150, opacity: 1 });
    gsap.set(dot, { fill: "#F5F2EB" });
    gsap.set(halo, { stroke: "#F5F2EB", opacity: 0.35, scale: 1 });

    tl.call(() =>
      setCaption({
        step: "01. Validate",
        detail: "POST /api/chat passes Zod schema check; inspecting breaker state.",
      }),
    );
    pulse(nodeClient);
    tl.to(pkt, { x: 282, y: 150, duration: 0.56, ease: "power3.inOut" });
    pulse(nodeGuard);

    if (next === "success") {
      tl.call(() =>
        setCaption({
          step: "02. Primary route",
          detail: "OpenAI breaker CLOSED — forwarding request to gpt-4.1-mini.",
        }),
      );
      tl.to(pkt, { x: 500, y: 88, duration: 0.62, ease: "power3.inOut" });
      pulse(nodeOpenai);
      tl.to(dot, { fill: "#8FD694", duration: 0.18 }, "<");
      tl.to(halo, { stroke: "#8FD694", duration: 0.18 }, "<");
      tl.call(() =>
        setCaption({
          step: "03. Returned 200",
          detail: "Response normalized and logged with zero retries.",
        }),
      );
      tl.to(pkt, { x: 716, y: 150, duration: 0.58, ease: "power3.inOut" });
      pulse(nodeResp);
      tl.to(pkt, { opacity: 0, duration: 0.4, delay: 0.35 });
    } else if (next === "failover") {
      tl.call(() =>
        setCaption({
          step: "02. Upstream 502",
          detail: "OpenAI attempt failed — running retry backoff before failover.",
        }),
      );
      tl.to(pkt, { x: 500, y: 88, duration: 0.56, ease: "power3.inOut" });
      tl.to(dot, { fill: "#E53935", duration: 0.14 });
      tl.to(halo, { stroke: "#E53935", scale: 1.55, opacity: 0.65, duration: 0.22 }, "<");
      tl.to(halo, { scale: 1, opacity: 0.3, duration: 0.22 });
      tl.to(pkt, { x: 484, duration: 0.09 })
        .to(pkt, { x: 514, duration: 0.09 })
        .to(pkt, { x: 500, duration: 0.09 });
      pulse(nodeOpenai);

      tl.call(() =>
        setCaption({
          step: "03. Fallback switch",
          detail: "Retries exhausted — redirecting live to gemini-3.5-flash-lite.",
        }),
      );
      tl.to(pkt, { x: 500, y: 214, duration: 0.62, ease: "expo.inOut" });
      tl.to(dot, { fill: "#F5F2EB", duration: 0.2 }, "-=0.18");
      tl.to(halo, { stroke: "#F5F2EB", duration: 0.2 }, "<");
      pulse(nodeGemini);

      tl.call(() =>
        setCaption({
          step: "04. Recovered 200",
          detail: "Gemini returned a normalized response without dropping the caller.",
        }),
      );
      tl.to(pkt, { x: 716, y: 150, duration: 0.58, ease: "power3.inOut" });
      pulse(nodeResp);
      tl.to(pkt, { opacity: 0, duration: 0.4, delay: 0.4 });
    } else {
      tl.call(() =>
        setCaption({
          step: "02. Fail fast",
          detail: "OpenAI breaker OPEN (503 CIRCUIT_OPEN) — bypassing immediately.",
        }),
      );
      tl.to(dot, { fill: "#E53935", duration: 0.14 });
      tl.to(halo, { stroke: "#E53935", scale: 1.55, opacity: 0.6, duration: 0.22 }, "<");
      tl.to(halo, { scale: 1, opacity: 0.3, duration: 0.22 });
      tl.to(pkt, { x: 500, y: 214, duration: 0.62, ease: "power3.inOut" });
      pulse(nodeGemini);

      tl.call(() =>
        setCaption({
          step: "03. Returned 200",
          detail: "Gemini answered directly with zero upstream timeout wait.",
        }),
      );
      tl.to(dot, { fill: "#8FD694", duration: 0.18 });
      tl.to(halo, { stroke: "#8FD694", duration: 0.18 }, "<");
      tl.to(pkt, { x: 716, y: 150, duration: 0.56, ease: "power3.inOut" });
      pulse(nodeResp);
      tl.to(pkt, { opacity: 0, duration: 0.4, delay: 0.4 });
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => runSimulation("failover"), 650);
    return () => {
      window.clearTimeout(id);
      tlRef.current?.kill();
    };
  }, [runSimulation]);

  useEffect(() => {
    if (externalTrigger) {
      runSimulation(externalTrigger.scenario);
    }
  }, [externalTrigger, runSimulation]);

  const openaiState = openaiBreaker?.state ?? "CLOSED";
  const geminiState = geminiBreaker?.state ?? "CLOSED";

  return (
    <div className="border-y border-[var(--line)] bg-[#070707]">
      <div className="py-5 px-5 sm:px-8 border-b border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-sm font-semibold text-[#F5F2EB]">
            Routing Flow
          </span>
          <span className="text-xs font-mono text-[var(--fg-muted)]">
            Live packet simulator
          </span>
        </div>

        <div className="flex items-center gap-6 text-xs font-mono overflow-x-auto">
          {(
            [
              { id: "success", label: "Nominal" },
              { id: "failover", label: "502 Failover" },
              { id: "circuit_open", label: "Open Breaker" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-active={scenario === opt.id}
              onClick={() => runSimulation(opt.id)}
              className={`ys-link pb-0.5 ${
                scenario === opt.id
                  ? "text-[#F5F2EB]"
                  : "text-[var(--fg-muted)] hover:text-[#F5F2EB]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="px-4 sm:px-8 py-6">
        <svg
          ref={svgRef}
          viewBox="0 0 820 300"
          className="w-full h-auto block"
          role="img"
          aria-label="Interactive animated routing diagram from client through ModelMesh to OpenAI primary and Gemini fallback"
        >
          <defs>
            <pattern
              id="ys-dots"
              x="0"
              y="0"
              width="28"
              height="28"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="1.5" cy="1.5" r="0.85" fill="rgba(245,242,235,0.12)" />
            </pattern>
          </defs>
          <rect x="0" y="0" width="820" height="300" fill="url(#ys-dots)" />

          <line
            x1="168"
            y1="150"
            x2="214"
            y2="150"
            stroke="rgba(245,242,235,0.55)"
            strokeWidth="1.25"
          />

          <path
            d="M 350 150 C 392 150, 392 88, 426 88"
            fill="none"
            stroke={
              scenario === "circuit_open"
                ? "rgba(245,242,235,0.16)"
                : "rgba(245,242,235,0.65)"
            }
            strokeWidth="1.25"
            strokeDasharray={scenario === "circuit_open" ? "4 6" : undefined}
          />

          <path
            d="M 350 150 C 392 150, 392 214, 426 214"
            fill="none"
            stroke={
              scenario === "circuit_open"
                ? "#E53935"
                : "rgba(245,242,235,0.2)"
            }
            strokeWidth={scenario === "circuit_open" ? "1.6" : "1.25"}
            className={scenario === "circuit_open" ? "ys-flow-line" : ""}
          />

          <path
            d="M 500 120 L 500 182"
            fill="none"
            stroke="#E53935"
            strokeWidth="1.5"
            className={scenario === "failover" ? "ys-flow-line" : ""}
            opacity={scenario === "failover" ? 0.95 : 0.25}
          />

          <path
            d="M 574 88 C 612 88, 616 150, 648 150"
            fill="none"
            stroke={
              scenario === "success"
                ? "#8FD694"
                : "rgba(245,242,235,0.2)"
            }
            strokeWidth={scenario === "success" ? "1.6" : "1.25"}
          />

          <path
            d="M 574 214 C 612 214, 616 150, 648 150"
            fill="none"
            stroke={
              scenario !== "success"
                ? "rgba(245,242,235,0.75)"
                : "rgba(245,242,235,0.2)"
            }
            strokeWidth={scenario !== "success" ? "1.6" : "1.25"}
          />

          <g data-node="client">
            <rect
              x="32"
              y="118"
              width="136"
              height="64"
              fill="#0A0A0A"
              stroke="rgba(245,242,235,0.34)"
              strokeWidth="1"
            />
            <text
              x="100"
              y="146"
              textAnchor="middle"
              fontSize="12"
              fontWeight="600"
              fill="#F5F2EB"
            >
              Client
            </text>
            <text
              x="100"
              y="164"
              textAnchor="middle"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
              fill="rgba(245,242,235,0.52)"
            >
              POST /api/chat
            </text>
          </g>

          <g data-node="guard">
            <rect x="214" y="114" width="136" height="72" fill="#F5F2EB" />
            <text
              x="282"
              y="146"
              textAnchor="middle"
              fontSize="12"
              fontWeight="700"
              fill="#050505"
            >
              ModelMesh
            </text>
            <text
              x="282"
              y="164"
              textAnchor="middle"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
              fill="rgba(5,5,5,0.68)"
            >
              Guard · Retry
            </text>
          </g>

          <g data-node="openai">
            <rect
              x="426"
              y="56"
              width="148"
              height="64"
              fill="#0A0A0A"
              stroke={
                openaiState === "OPEN" || scenario === "failover"
                  ? "#E53935"
                  : "rgba(245,242,235,0.34)"
              }
              strokeWidth="1"
            />
            <text
              x="500"
              y="84"
              textAnchor="middle"
              fontSize="12"
              fontWeight="600"
              fill="#F5F2EB"
            >
              OpenAI
            </text>
            <text
              x="500"
              y="102"
              textAnchor="middle"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
              fill={
                openaiState === "OPEN"
                  ? "#E53935"
                  : "rgba(245,242,235,0.52)"
              }
            >
              gpt-4.1-mini · {openaiState}
            </text>
          </g>

          <g data-node="gemini">
            <rect
              x="426"
              y="182"
              width="148"
              height="64"
              fill="#0A0A0A"
              stroke={
                geminiState === "OPEN"
                  ? "#E53935"
                  : "rgba(245,242,235,0.34)"
              }
              strokeWidth="1"
            />
            <text
              x="500"
              y="210"
              textAnchor="middle"
              fontSize="12"
              fontWeight="600"
              fill="#F5F2EB"
            >
              Gemini
            </text>
            <text
              x="500"
              y="228"
              textAnchor="middle"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
              fill={
                geminiState === "OPEN"
                  ? "#E53935"
                  : "rgba(245,242,235,0.52)"
              }
            >
              3.5-flash-lite · {geminiState}
            </text>
          </g>

          <g data-node="response">
            <rect
              x="648"
              y="118"
              width="136"
              height="64"
              fill="#0A0A0A"
              stroke="rgba(245,242,235,0.34)"
              strokeWidth="1"
            />
            <text
              x="716"
              y="146"
              textAnchor="middle"
              fontSize="12"
              fontWeight="600"
              fill="#F5F2EB"
            >
              Response
            </text>
            <text
              x="716"
              y="164"
              textAnchor="middle"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
              fill="rgba(245,242,235,0.52)"
            >
              200 OK · JSON
            </text>
          </g>

          <g ref={packetRef} style={{ opacity: 0 }}>
            <circle
              data-halo
              cx="0"
              cy="0"
              r="14"
              fill="none"
              stroke="#F5F2EB"
              strokeWidth="1.25"
              opacity="0.35"
            />
            <circle data-dot cx="0" cy="0" r="5.5" fill="#F5F2EB" />
          </g>
        </svg>
      </div>

      <div className="py-4 px-5 sm:px-8 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <span className="font-mono font-semibold text-[#F5F2EB]">
            {caption.step}
          </span>
          <span className="text-[var(--fg-muted)]">{caption.detail}</span>
        </div>
        <button
          type="button"
          onClick={() => runSimulation(scenario)}
          className="font-mono text-[var(--fg-secondary)] hover:text-[#F5F2EB] underline underline-offset-4 whitespace-nowrap shrink-0"
        >
          Replay
        </button>
      </div>
    </div>
  );
}
