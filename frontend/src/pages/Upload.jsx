import { useState } from "react";
import api from "@/lib/api";
import { CloudArrowUp, FileCsv, CheckCircle, Warning } from "@phosphor-icons/react";

const SAMPLE_CSV = `invoice_no,invoice_date,vendor_gstin,vendor_name,state,hsn,taxable,tax_rate
INV-202603-100001,2026-03-05,27AAACR1000M1Z5,Reliance Industries,Maharashtra,8471,150000,18
INV-202603-100002,2026-03-08,29AAACR1001M1Z2,Infosys Tech,Karnataka,9983,250000,18
INV-202603-100003,2026-03-12,33AAACR1002M1Z1,Wipro Ltd,Tamil Nadu,9984,75000,12`;

export default function Upload() {
  const [file, setFile] = useState(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState("");

  const onDrop = (e) => {
    e.preventDefault(); setDrag(false);
    const f = e.dataTransfer.files?.[0];
    if (f) setFile(f);
  };

  const upload = async () => {
    if (!file) return;
    setBusy(true); setErr(""); setResult(null);
    try {
      const fd = new FormData(); fd.append("file", file);
      const { data } = await api.post("/upload/invoices", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setResult(data);
    } catch (e) {
      setErr(e.response?.data?.detail || e.message);
    } finally { setBusy(false); }
  };

  const downloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "sample_purchase_register.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-8 space-y-6 max-w-4xl" data-testid="upload-page">
      <div>
        <div className="text-[11px] uppercase tracking-[0.25em] text-muted-foreground">Ingestion</div>
        <h1 className="font-heading text-4xl font-black tracking-tight mt-1">Upload Center</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Bulk upload purchase register or GSTR-2A/2B JSON. CSV columns auto-detected.
        </p>
      </div>

      <div
        data-testid="dropzone"
        onDrop={onDrop}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        className={`border-2 border-dashed rounded-md p-12 text-center transition ${
          drag ? "border-foreground bg-accent" : "border-border bg-muted/40"
        }`}
      >
        <CloudArrowUp size={48} weight="thin" className="mx-auto text-muted-foreground" />
        <div className="mt-4 font-heading font-bold text-lg">Drop CSV file here</div>
        <div className="text-xs text-muted-foreground mt-1">or click to browse — up to 500K rows per session</div>
        <input
          data-testid="file-input"
          type="file"
          accept=".csv,.xlsx,.json"
          onChange={(e) => setFile(e.target.files?.[0])}
          className="block mx-auto mt-4 text-xs"
        />
        {file && (
          <div className="mt-3 inline-flex items-center gap-2 text-xs px-3 py-1.5 bg-card border border-border rounded">
            <FileCsv size={14} weight="bold" /> <span className="font-mono">{file.name}</span>
            <span className="text-muted-foreground">({(file.size / 1024).toFixed(1)} KB)</span>
          </div>
        )}
      </div>

      <div className="flex gap-3 flex-wrap">
        <button
          data-testid="upload-submit"
          onClick={upload}
          disabled={!file || busy}
          className="inline-flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2.5 text-sm font-semibold rounded-md disabled:opacity-50"
        >
          {busy ? "Uploading…" : "Upload & Validate"}
        </button>
        <button
          data-testid="download-sample"
          onClick={downloadSample}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm border border-border rounded-md hover:bg-accent"
        >
          <FileCsv size={14} weight="bold" /> Download sample CSV
        </button>
      </div>

      {err && (
        <div className="border border-destructive bg-destructive/10 p-4 rounded-md text-sm text-destructive flex gap-2 items-start">
          <Warning size={16} weight="bold" /> {err}
        </div>
      )}

      {result && (
        <div className="border border-[hsl(var(--success))] bg-[hsl(var(--success)/0.1)] p-5 rounded-md" data-testid="upload-result">
          <div className="flex items-center gap-2 text-[hsl(var(--success))] font-semibold">
            <CheckCircle size={18} weight="bold" /> Upload complete
          </div>
          <div className="grid grid-cols-3 gap-4 mt-4 text-sm">
            <div>
              <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Total rows</div>
              <div className="font-mono text-2xl font-bold">{result.total_rows}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Inserted</div>
              <div className="font-mono text-2xl font-bold text-[hsl(var(--success))]">{result.inserted}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Skipped (dup/invalid)</div>
              <div className="font-mono text-2xl font-bold text-[hsl(var(--warning))]">{result.skipped}</div>
            </div>
          </div>
          <div className="text-xs text-muted-foreground mt-3">Run reconciliation from the Workspace to match these.</div>
        </div>
      )}
    </div>
  );
}
