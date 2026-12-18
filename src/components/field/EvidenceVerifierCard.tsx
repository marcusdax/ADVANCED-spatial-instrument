import { useRef, useState, type ChangeEvent } from "react";
import { CheckCircle2, FileCheck2, ShieldAlert, Upload } from "lucide-react";
import { verifyExternalEvidenceBundle, type ExternalEvidenceAuditResult } from "@/field/chain";

export function EvidenceVerifierCard() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [filename, setFilename] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ExternalEvidenceAuditResult | null>(null);

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setFilename(file.name);
    try {
      const text = await file.text();
      const audit = await verifyExternalEvidenceBundle(text);
      setResult(audit);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="border border-line bg-paper p-3 space-y-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <FileCheck2 className="size-3.5 text-teal" aria-hidden />
          <p className="eyebrow">External Evidence Verifier</p>
        </div>
        <span className="stat text-[11px] text-sage">Offline SHA-256 Audit</span>
      </div>
      <p className="text-xs text-sage">
        Audit any exported Evidence JSON bundle independently offline by recomputing every SHA-256 link and the Merkle root.
      </p>

      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        onChange={(e) => void handleFile(e)}
        className="hidden"
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 border border-line-strong bg-elevated px-3 text-xs font-medium text-ink disabled:opacity-40"
      >
        <Upload className="size-3.5" aria-hidden />
        <span>{busy ? "Auditing Bundle..." : filename ? `Audit Another (${filename})` : "Verify Evidence JSON File"}</span>
      </button>

      {result && (
        <div className={`border p-2.5 text-xs space-y-1.5 ${result.ok ? "border-verified bg-elevated" : "border-oxblood bg-paper-warm"}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 font-semibold ${result.ok ? "text-verified" : "text-oxblood"}`}>
              {result.ok ? <CheckCircle2 className="size-3.5" aria-hidden /> : <ShieldAlert className="size-3.5" aria-hidden />}
              <span>{result.ok ? "VALID CUSTODY BUNDLE" : "VERIFICATION FAILED"}</span>
            </span>
            <span className="stat text-[11px] text-sage">{result.packetCode}</span>
          </div>
          <p className="text-ink">{result.address}</p>
          <p className="text-sage">{result.chainReason}</p>
          <div className="grid grid-cols-3 gap-1 border-t border-line pt-1.5 text-[11px]">
            <div>
              <span className="block text-sage">Records</span>
              <span className="stat text-ink">{result.recordCount}</span>
            </div>
            <div>
              <span className="block text-sage">Photos</span>
              <span className="stat text-ink">{result.photoCount}</span>
            </div>
            <div>
              <span className="block text-sage">OCR Docs</span>
              <span className="stat text-ink">{result.ocrDocCount}</span>
            </div>
          </div>
          {result.computedMerkle && (
            <p className="stat break-all border-t border-line pt-1 text-[10px] text-sage">
              Computed: {result.computedMerkle.slice(0, 28)}...
            </p>
          )}
        </div>
      )}
    </section>
  );
}
