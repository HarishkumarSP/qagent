// Choose the AI provider, model and key that every AI step uses.
import { useEffect, useState, type FormEvent } from "react";
import { CircleAlert, CircleCheck, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { LLM_PROVIDERS, LlmProvider, type LlmConfig } from "@qagent/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorState, LoadingRows } from "@/components/States";
import { isChecking, useLlmAction, useLlmConfigs } from "@/lib/llm";
import { cn } from "@/lib/utils";

const ACTIVE = "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";

export function AiModelPage() {
  const { data: configs, isLoading, error, refetch } = useLlmConfigs();
  const act = useLlmAction();
  const [picked, setPicked] = useState<LlmProvider | null>(null);
  const active = configs?.find((c) => c.is_active);
  const provider = picked ?? active?.provider ?? "anthropic";

  return (
    <div className="max-w-5xl p-8">
      <h1 className="text-2xl font-semibold tracking-tight">AI model</h1>
      <p className="mt-1 text-sm text-muted-foreground">Every AI step, in all projects, uses the provider you choose here. Page content of the app under test is sent to that provider.</p>

      {isLoading && <div className="mt-6"><LoadingRows rows={3} /></div>}
      {error && <div className="mt-6"><ErrorState error={error} onRetry={() => refetch()} /></div>}
      {configs && (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-5 py-4 text-sm">
            <p>
              <span className="text-muted-foreground">In use: </span>
              {active ? `${LLM_PROVIDERS[active.provider].label}, ${active.model}` : "Claude, with the key from the runner's .env file"}
            </p>
            {active && (
              <Button size="sm" variant="ghost" disabled={act.isPending} onClick={() => act.mutate({ fn: "activate_llm_config", args: { p_provider: null } }, { onError: (e) => toast.error(e.message) })}>
                Use the .env key instead
              </Button>
            )}
          </div>
          <div className="mt-6 grid gap-6 md:grid-cols-[16rem_1fr]">
            <nav className="space-y-1" aria-label="AI providers">
              {LlmProvider.options.map((p) => {
                const c = configs.find((x) => x.provider === p);
                return (
                  <button key={p} onClick={() => setPicked(p)} aria-current={p === provider}
                    className={cn("flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-muted/50", p === provider && "bg-muted")}>
                    {LLM_PROVIDERS[p].label}
                    {c?.is_active ? <Badge variant="outline" className={ACTIVE}>In use</Badge> : c && <span className="text-xs text-muted-foreground">Saved</span>}
                  </button>
                );
              })}
            </nav>
            <ProviderForm key={provider} provider={provider} config={configs.find((c) => c.provider === provider)} />
          </div>
        </>
      )}
    </div>
  );
}

function ProviderForm({ provider, config }: { provider: LlmProvider; config?: LlmConfig }) {
  const info = LLM_PROVIDERS[provider];
  const custom = provider === "custom";
  const act = useLlmAction();
  const [key, setKey] = useState("");
  const [model, setModel] = useState(config?.model || (provider === "anthropic" ? "claude-sonnet-5-5" : ""));
  const [url, setUrl] = useState(config?.base_url ?? "");

  const checking = config ? isChecking(config) : false;
  const changed = Boolean(key) || model.trim() !== (config?.model ?? "") || (custom && url.trim() !== (config?.base_url ?? ""));
  const urlOk = !custom || /^https?:\/\/\S+$/.test(url.trim());
  const canTest = urlOk && (Boolean(key.trim()) || Boolean(config?.has_key) || custom);

  async function run(fn: "save_llm_config" | "activate_llm_config" | "remove_llm_config", args: Record<string, unknown>, done?: string) {
    try {
      await act.mutateAsync({ fn, args });
      if (done) toast.success(done);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
      return false;
    }
  }
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const saved = await run("save_llm_config", { p_provider: provider, p_model: model.trim(), p_base_url: custom ? url.trim() : null, p_api_key: key.trim() || null });
    if (saved) setKey(""); // drop the key from memory
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5 rounded-lg border border-border p-5">
      <h2 className="font-medium">{info.label}</h2>
      {custom && (
        <div className="space-y-2">
          <Label htmlFor="url">Server address</Label>
          <Input id="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://localhost:11434/v1" />
          <p className="text-xs text-muted-foreground">Any OpenAI-compatible API, for example Ollama on this computer. The runner must be able to reach it. If you change the address, enter the key again.</p>
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="key">API key{custom && " (if the server needs one)"}</Label>
        <Input id="key" type="password" autoComplete="new-password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={config?.has_key ? "Saved. Type here to replace it." : "Paste the key"} />
        <p className="text-xs text-muted-foreground">
          Stored encrypted in Vault. It is never shown again or logged.
          {info.keysUrl && <> <a href={info.keysUrl} target="_blank" rel="noreferrer" className="text-foreground underline">Get a key</a></>}
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="model">Model</Label>
        <Input id="model" value={model} onChange={(e) => setModel(e.target.value)} list="models" autoComplete="off" placeholder="Leave empty and test to load the list" />
        <datalist id="models">{config?.models.map((m) => <option key={m} value={m} />)}</datalist>
        {config && config.models.length > 0 && <p className="text-xs text-muted-foreground">{config.models.length} models available. Click the field or type to search.</p>}
      </div>

      {config && <CheckResult key={config.updated_at} config={config} />}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant={config?.check_status === "ok" && !changed ? "outline" : "default"} disabled={!canTest || checking || act.isPending}>
          {checking && <Loader2 className="size-4 animate-spin" />} {checking ? "Testing…" : "Save and test"}
        </Button>
        {!config?.is_active && (
          <Button type="button" disabled={config?.check_status !== "ok" || changed || act.isPending} title={config?.check_status !== "ok" || changed ? "Save and test first" : undefined}
            onClick={() => run("activate_llm_config", { p_provider: provider }, `QAgent now uses ${info.label}`)}>
            Use this model
          </Button>
        )}
        {config && (
          <Button type="button" variant="ghost" disabled={act.isPending} onClick={() => run("remove_llm_config", { p_provider: provider }, `${info.label} removed`)}>
            <Trash2 className="size-4" /> Remove
          </Button>
        )}
      </div>
    </form>
  );
}

function CheckResult({ config: c }: { config: LlmConfig }) {
  const checking = isChecking(c);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 15_000);
    return () => clearTimeout(timer);
  }, []);
  if (checking)
    return slow && c.check_status === "queued" ? (
      <p role="status" className="text-sm text-amber-300">The runner has not picked this up. Check that it is started (pnpm dev:runner) and not busy with a job.</p>
    ) : (
      <p role="status" className="text-sm text-muted-foreground">Testing the key and the model…</p>
    );
  if (!c.check_message) return null;
  const tone = { ok: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200", failed: "border-red-500/40 bg-red-500/10 text-red-200" }[c.check_status as string] ?? "border-border";
  const Icon = c.check_status === "failed" ? CircleAlert : CircleCheck;
  return (
    <p role={c.check_status === "failed" ? "alert" : "status"} className={cn("flex items-start gap-2 rounded-md border px-3 py-2 text-sm break-words", tone)}>
      <Icon className="mt-0.5 size-4 shrink-0" /> <span className="min-w-0">{c.check_message}</span>
    </p>
  );
}
