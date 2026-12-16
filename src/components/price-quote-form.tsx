"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import dynamic from "next/dynamic";

const BookInstallDialog = dynamic(
  () => import("@/components/book-install-dialog").then((mod) => mod.BookInstallDialog),
  { ssr: false },
);
import { SubcontractorQuote } from "@/components/subcontractor-quote";
import { ProposalButton, ServiceQuoteResult } from "@/components/service-quote-result";
import { Banner, Button, Field, Input, Select } from "@/components/pulse/ui";
import { Checkbox } from "@/components/ui/checkbox";
import { loadSavedAccess, priceSalesOrder } from "@/features/operations/price-actions";
import { accessAnswersSavable } from "@/lib/installs/access-answers";
import { quoteButtons, quoteFailureText } from "@/lib/pulse/quote-segment";
import { QuoteAccessFields, SavedAccess, draftFromStored, type AccessDraft } from "@/components/quote-access";

const SEGMENTS = [
  ["independent", "Independent"],
  ["franchisee", "Franchisee"],
  ["trade", "Trade"],
  ["big_corporate", "Big corporate"],
] as const;

export function PriceQuoteForm({
  cin7Connected,
  initialOrder = "",
  initialAccess = null,
  initialCustomerName = "",
  initialInstallDate = "",
  repName = "",
  longCarryThresholdM,
  presentation = "page",
  serviceIncluded = false,
  onCreated,
}: {
  cin7Connected: boolean;
  initialOrder?: string;
  initialAccess?: unknown;
  initialCustomerName?: string;
  initialInstallDate?: string;
  repName?: string;
  longCarryThresholdM: number;
  presentation?: "page" | "modal";
  serviceIncluded?: boolean;
  onCreated?: (quoteId: string) => void;
}) {
  const [sold, sellOrder, selling] = useActionState(priceSalesOrder, null);
  const [orderNumber, setOrderNumber] = useState(initialOrder);
  const [segment, setSegment] = useState("");
  const [access, setAccess] = useState<AccessDraft>(() => draftFromStored(initialAccess));
  const [knownCustomer, setKnownCustomer] = useState(initialCustomerName);
  const [knownInstallDate, setKnownInstallDate] = useState(initialInstallDate);
  const [includeService, setIncludeService] = useState(serviceIncluded);
  const modal = presentation === "modal";
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [sitePostcode, setSitePostcode] = useState("");
  const [postcodeTouched, setPostcodeTouched] = useState(false);
  const [failureHidden, setFailureHidden] = useState(false);
  const [pendingMode, setPendingMode] = useState<"jordan" | "subcontractor" | null>(null);
  const [trackedSold, setTrackedSold] = useState(sold);
  if (sold !== trackedSold) {
    setTrackedSold(sold);
    setFailureHidden(false);
    setPostcodeTouched(false);
    if (sold?.postcodeEditable || sold?.needsPostcode) setSitePostcode(sold.postcode || sold.quote?.postcode || "");
  }
  const formRef = useRef<HTMLFormElement>(null);
  const filledFor = useRef(initialOrder.trim());
  const createdFor = useRef<string | null>(null);
  const accessReady = accessAnswersSavable(access) != null;
  const buttons = quoteButtons({
    orderNumber,
    segment,
    hasPdf: pdfFile != null,
    accessReady,
    pending: selling ? pendingMode ?? "jordan" : null,
  });

  useEffect(() => {
    const input = formRef.current?.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input || !pdfFile) return;
    const transfer = new DataTransfer();
    transfer.items.add(pdfFile);
    input.files = transfer.files;
  }, [pdfFile, sold]);

  const toastedSale = useRef<string | null>(null);
  useEffect(() => {
    if (modal || !sold?.ok || !sold.message || toastedSale.current === sold.message) return;
    toastedSale.current = sold.message;
    toast.success(sold.message);
  }, [sold]);

  const quote = sold?.quote;
  const failure = failureHidden || selling ? null : quoteFailureText(sold);

  useEffect(() => {
    if (!modal || !sold?.ok) return;
    const id = sold.quote?.savedQuoteId;
    if (!id || createdFor.current === id) return;
    createdFor.current = id;
    onCreated?.(id);
  }, [modal, onCreated, sold]);

  function choosePdf(file: File) {
    setPdfFile(file);
    setFailureHidden(true);
  }

  return (
    <div className="space-y-6">
      {modal && selling ? (
        <div role="status" className="flex flex-col items-center gap-3 py-16">
          <span className="size-8 animate-spin rounded-full border-2 border-line border-t-ink" />
          <p className="font-display text-3xl">Generating</p>
        </div>
      ) : null}
      <form
        hidden={modal && selling}
        ref={formRef}
        action={sellOrder}
        className="space-y-4"
        onSubmit={(event) => {
          const submitter = (event.nativeEvent as SubmitEvent).submitter;
          const value = submitter instanceof HTMLButtonElement ? submitter.value : "";
          setPendingMode(value === "subcontractor" ? "subcontractor" : "jordan");
        }}
      >
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_16rem] md:items-end">
        <Field label="Order number">
          <Input
            name="quoteNumber"
            value={orderNumber}
            onChange={(event) => {
              setOrderNumber(event.target.value);
              setFailureHidden(true);
            }}
            onBlur={(event) => {
              const order = event.target.value.trim();
              if (!order || order === filledFor.current) return;
              filledFor.current = order;
              void loadSavedAccess(order).then((saved) => {
                setAccess(draftFromStored(saved?.answers));
                setKnownCustomer(saved?.customerName ?? "");
                setKnownInstallDate(saved?.installDate ?? "");
              });
            }}
            placeholder={cin7Connected ? "SO-00490" : "FIXTURE-Q-1001"}
          />
        </Field>
        <Field label="Segment">
          <Select
            name="segment"
            required
            value={segment}
            onChange={(event) => {
              setSegment(event.target.value);
              setFailureHidden(true);
            }}
          >
            <option value="" disabled />
            {SEGMENTS.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Select>
        </Field>
        </div>
        <QuoteAccessFields
          draft={access}
          onChange={setAccess}
          repName={repName}
          customerName={sold?.quote?.customerName || knownCustomer}
          installDate={knownInstallDate}
          longCarryThresholdM={longCarryThresholdM}
          showKit={!sold?.ok}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" name="mode" value="jordan" disabled={!buttons.jordan.enabled}>
            {buttons.jordan.label}
          </Button>
          <Button type="submit" name="mode" value="subcontractor" variant="secondary" disabled={!buttons.subcontractor.enabled}>
            {buttons.subcontractor.label}
          </Button>
          {buttons.reason ? <p className="text-sm text-grey">{buttons.reason}</p> : null}
        </div>
        <input type="hidden" name="alsoService" value={includeService ? "yes" : ""} />
        <Field label="Or upload the quote PDF">
          <QuoteFileDrop onReady={choosePdf} />
        </Field>
        {sold?.needsPostcode || sold?.postcodeEditable ? (
          <Field label="Delivery postcode">
            <input type="hidden" name="postcodeTouched" value={postcodeTouched ? "yes" : ""} />
            <Input
              name="sitePostcode"
              value={sitePostcode}
              onChange={(event) => {
                setSitePostcode(event.target.value);
                setPostcodeTouched(true);
                setFailureHidden(true);
              }}
              autoComplete="postal-code"
            />
          </Field>
        ) : null}
      </form>
      {modal ? null : (
        <label className="flex min-h-11 items-start gap-3 text-sm font-semibold text-ink">
          <Checkbox checked={includeService} onCheckedChange={(checked) => setIncludeService(checked === true)} />
          <span>Also quote proactive maintenance and extended warranty</span>
        </label>
      )}
      {modal ? null : selling ? (
        <div role="status" className="rounded-3xl border border-line bg-card px-6 py-8">
          <p className="font-display text-3xl">{pendingMode === "subcontractor" ? "Drafting" : "Calculating…"}</p>
          {pdfFile ? <p className="mt-2 text-sm text-grey">The file is not kept.</p> : null}
        </div>
      ) : null}
      {failure ? <Banner tone="error">{failure}</Banner> : null}
      {modal || !(sold?.ok && sold.access) ? null : <SavedAccess answers={sold.access} kit={sold.kit ?? []} lines={sold.accessLines} />}
      {modal || !sold?.subcontractor ? null : <SubcontractorQuote offer={sold.subcontractor} />}
      {modal || sold?.subcontractor || quote?.customerPrice == null ? null : <InstallPriceCard price={quote.customerPrice} quoteNumber={quote.quoteNumber} postcode={quote.postcode} addressNote={quote.addressNote} notes={quote.provisionalNotes} installDays={quote.installDays} />}
      {modal || sold?.subcontractor || !includeService || !quote?.service ? null : (
        <>
          <ServiceQuoteResult service={quote.service} />
          <ProposalButton quoteId={quote.service.id} />
        </>
      )}
      {modal || sold?.subcontractor || quote?.customerPrice == null || quote.contactEmail ? null : (
        <p className="text-sm">{quote.missingCin7Email ? "Cin7 has no customer email on this order. Add one before booking." : "Add the customer's email before booking."}</p>
      )}
      {modal || sold?.subcontractor || !quote?.savedQuoteId ? null : (
        <BookInstallDialog quoteId={quote.savedQuoteId} contactEmail={quote.contactEmail ?? null} missingCin7Email={quote.missingCin7Email} warranty={includeService ? warrantyPrices(quote.service) : null} installDays={quote.installDays ?? 1} localSite={quote.localSite === true} />
      )}
    </div>
  );
}

function QuoteFileDrop({ onReady }: { onReady: (file: File) => void }) {
  const [fileName, setFileName] = useState("");

  function assign(input: HTMLInputElement, file: File | null) {
    const transfer = new DataTransfer();
    if (file) transfer.items.add(file);
    input.files = transfer.files;
    setFileName(file?.name ?? "");
    if (file) onReady(file);
  }

  return (
    <div
      className="flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-field px-4 py-6 text-center"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        const input = event.currentTarget.querySelector("input");
        if (input) assign(input, event.dataTransfer.files?.[0] ?? null);
      }}
    >
      <Upload className="mb-2 size-5 text-muted-foreground" aria-hidden="true" />
      <span className="text-sm font-semibold">{fileName || "Drop a PDF here, or choose a file"}</span>
      <input
        name="quotePdf"
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          setFileName(file?.name ?? "");
          if (file) onReady(file);
        }}
      />
    </div>
  );
}

function money(value: number) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(value);
}

function warrantyPrices(service: { missingLines?: { sku: string }[]; prices?: { prices: { annualPm: number; twiceYearlyPm: number; extendedWarrantyOneOff: number; annualBundleYear1: number | null; twiceBundleYear1: number | null } }[] } | null | undefined) {
  if (service?.missingLines?.length) return null;
  return service?.prices?.[0]?.prices ?? null;
}

function InstallPriceCard({ price, quoteNumber, postcode, addressNote, notes = [], installDays }: { price: number; quoteNumber?: string; postcode?: string; addressNote?: string; notes?: string[]; installDays?: number }) {
  const detail = [quoteNumber, addressNote || postcode].filter(Boolean).join(" · ");
  const days = Math.max(1, installDays ?? 1);
  return (
    <div className="rounded-3xl border border-line bg-card px-6 py-6">
      {detail ? <p className="text-sm text-grey">{detail}</p> : null}
      <p className="mt-2 text-sm text-grey">Install price</p>
      <p className="font-display text-4xl">{money(price)}</p>
      <p className="mt-2 text-sm text-grey">ex VAT</p>
      <p className="mt-3 text-sm font-semibold">Install length: {days} {days === 1 ? "day" : "days"}</p>
      {notes.length ? <p className="mt-2 text-sm font-semibold">Provisional. {notes.join(" ")}</p> : null}
    </div>
  );
}
