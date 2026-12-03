"use client";

import { RefreshCw, Trash2, Upload } from "lucide-react";
import { useRef, useTransition } from "react";
import { useConfirm } from "@/components/admin/confirm";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { MAX_LOGO_BYTES, type AdminProduct } from "@/domain/game-admin";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import type { ActionResult } from "@/lib/action";
import { setGameIconAction, setGameLogoAction, setGameProductAction, syncGamesAction } from "@/server/actions/admin";

function useSave() {
  const toast = useToast();
  const [pending, start] = useTransition();
  const save = (action: () => Promise<ActionResult>, done: string) =>
    start(async () => {
      const r = await action();
      if (r.ok) toast.success(r.message ?? done);
      else toast.error(r.error);
    });
  return { pending, save };
}

/** Offer a provider in the members' lobby, or take it off (games in progress still settle). */
export function GameSwitch({ product }: { product: AdminProduct }) {
  const { t } = useI18n();
  const ga = t.admin.content.games;
  const k = t.admin.shell.confirm;
  const ask = useConfirm();
  const { pending, save } = useSave();
  const { id, name, enabled } = product;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={fmt(ga.switchLabel, { name })}
      aria-busy={pending || undefined}
      disabled={pending}
      onClick={async () => {
        const answer = await ask(
          enabled
            ? { title: k.gameOff, tone: "danger", details: [[ga.productCol, name]], note: k.gameOffNote, confirmLabel: ga.turnOff }
            : { title: k.gameOn, details: [[ga.productCol, name]], confirmLabel: ga.turnOn },
        );
        if (answer.ok) save(() => setGameProductAction(id, !enabled), ga.sync);
      }}
      className={`inline-flex h-8 w-14 items-center rounded-full px-1 transition-colors disabled:opacity-50 ${enabled ? "justify-end bg-success" : "justify-start bg-ink-3"}`}
    >
      <span className="size-6 rounded-full bg-white shadow-card" />
    </button>
  );
}

/** A provider's logo or icon: the picture itself uploads a new one, which is saved at once. */
export function GameImageCell({ picture, id, name, file }: { picture: "logo" | "icon"; id: string; name: string; file: string | null }) {
  const ga = useI18n().t.admin.content.games;
  const ask = useConfirm();
  const toast = useToast();
  const { pending, save } = useSave();
  const input = useRef<HTMLInputElement>(null);
  const w =
    picture === "icon"
      ? { col: ga.iconCol, upload: ga.iconUpload, change: ga.iconChange, remove: ga.iconRemove, confirm: ga.iconRemoveConfirm, action: setGameIconAction, size: "size-11" }
      : { col: ga.logoCol, upload: ga.logoUpload, change: ga.logoChange, remove: ga.logoRemove, confirm: ga.logoRemoveConfirm, action: setGameLogoAction, size: "h-11 w-20" };
  const label = `${file ? w.change : w.upload} ${name}`;
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        disabled={pending}
        aria-busy={pending || undefined}
        aria-label={label}
        title={file ? w.change : w.upload}
        onClick={() => input.current?.click()}
        className={`grid ${w.size} shrink-0 grid-rows-1 place-items-center overflow-hidden rounded-control p-1 disabled:opacity-50 ${
          file ? "bg-ink hover:opacity-80" : "border border-dashed border-line-strong text-brand hover:bg-panel"
        }`}
      >
        {file ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/media/${file}`} alt="" className="size-full min-h-0 object-contain" />
        ) : (
          <Upload className="size-4" aria-hidden="true" />
        )}
      </button>
      {file && (
        <Button
          variant="dangerGhost"
          size="iconSm"
          disabled={pending}
          aria-label={`${w.remove} ${name}`}
          title={w.remove}
          onClick={async () => {
            const answer = await ask({ title: w.confirm, tone: "danger", details: [[ga.productCol, name]], confirmLabel: w.remove });
            if (answer.ok) save(() => w.action(id, null), w.col);
          }}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = "";
          if (!picked) return;
          // Larger files would exceed the server action body limit and fail without a message.
          if (picked.size > MAX_LOGO_BYTES) return toast.error(ga.logoTooBig);
          const form = new FormData();
          form.set("image", picked);
          save(() => w.action(id, form), w.col);
        }}
      />
    </div>
  );
}

/** Pulls the providers and games from the aggregator now. */
export function GameSyncButton({ ready }: { ready: boolean }) {
  const ga = useI18n().t.admin.content.games;
  const { pending, save } = useSave();
  return (
    <Button variant="secondary" size="sm" loading={pending} disabled={!ready} onClick={() => save(syncGamesAction, ga.sync)}>
      {!pending && <RefreshCw className="size-4" aria-hidden="true" />}
      {ga.sync}
    </Button>
  );
}
