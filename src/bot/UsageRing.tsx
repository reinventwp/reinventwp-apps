import { Box, ButtonBase, Link, Popover, Stack, Tooltip, Typography } from "@mui/material";
import { useState, type MouseEvent } from "react";
import hubApps from "../apps";
import strings from "../strings";
import type { HubApp } from "../types";
import { suitePassStep } from "./agentLink";
import { LINK_SX } from "./linkStyle";
import { level, percent, resetLabel, ringShare, shareOf, type AssistantUsage, type UsageWindow } from "./usage";
import { ink } from "./colors";

const SUITE_URL = "https://reinventwp.com/suite";
const COLOR = { ok: "rgb(var(--rwpbot-brand, 25, 118, 210))", near: "var(--rwpbot-warning, #b26a00)", full: "var(--rwpbot-error, #d32f2f)" } as const;
const TRACK = ink(0.12);

/** The small ring: how full the window closest to its limit is. */
function Ring({ share }: { share: number }) {
  const r = 6.5;
  const length = 2 * Math.PI * r;
  return (
    <Box component="svg" viewBox="0 0 18 18" sx={{ width: 16, height: 16, display: "block", transform: "rotate(-90deg)" }}>
      <circle cx={9} cy={9} r={r} fill="none" stroke={TRACK} strokeWidth={2.5} />
      <circle
        cx={9}
        cy={9}
        r={r}
        fill="none"
        stroke={COLOR[level(share)]}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeDasharray={`${Math.max(share * length, share > 0 ? 1 : 0)} ${length}`}
      />
    </Box>
  );
}

/**
 * One window in the popup, in two lines so nothing is squeezed in the narrow panel: its name and how much is used
 * ("9%", or "2 / 30" for images) over its bar, then when it starts again.
 */
function WindowRow({ label, window, amount }: { label: string; window: UsageWindow; amount?: string }) {
  const share = shareOf(window);
  const resets = resetLabel(window.resets_at);
  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1.5}>
        <Typography variant="body2" noWrap sx={{ fontWeight: 500, minWidth: 0 }}>
          {label}
        </Typography>
        <Typography variant="body2" sx={{ fontWeight: 600, flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>
          {amount ?? percent(window)}
        </Typography>
      </Stack>
      <Box sx={{ mt: 0.75, height: 4, borderRadius: 2, bgcolor: TRACK, overflow: "hidden" }}>
        <Box sx={{ height: "100%", width: `${share * 100}%`, minWidth: share > 0 ? 3 : 0, borderRadius: 2, bgcolor: COLOR[level(share)] }} />
      </Box>
      {resets && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5 }}>
          {strings.ask_usage_resets.replace("%s", resets)}
        </Typography>
      )}
    </Box>
  );
}

/** "{before}<link>{after}" from a "%s" template. */
function Sentence({ template, link }: { template: string; link: { href: string; label: string; external: boolean } }) {
  const [before, after = ""] = template.split("%s");
  return (
    <>
      {before}
      <Link href={link.href} target={link.external ? "_blank" : undefined} rel={link.external ? "noopener" : undefined} underline="always" sx={LINK_SX}>
        {link.label}
      </Link>
      {after}
    </>
  );
}

/** "Have a Suite Pass? Then …": the words "Suite Pass" link to its page on reinventwp.com, with the hub's tracking tags. */
function HaveSuitePass({ apps }: { apps: HubApp[] }) {
  const [before, rest = ""] = strings.ask_usage_have.split("{suite}");
  return (
    <>
      {before}
      <Link href={hubApps.siteLink(SUITE_URL, "assistant", "usage_ring")} target="_blank" rel="noopener" underline="always" sx={LINK_SX}>
        {strings.ask_usage_suite_name}
      </Link>
      <Sentence template={rest} link={suitePassStep(apps)} />
    </>
  );
}

/**
 * On the free plan: where to get the Suite Pass (not for sites that already pay for a Reinvent WP licence), and that
 * a Suite Pass is confirmed through AI Agent: install it, activate it, or enter the key in it.
 */
function FreeSteps({ apps, paid }: { apps: HubApp[]; paid: boolean }) {
  return (
    <Stack spacing={0.75} sx={{ pt: 1.25, borderTop: `1px solid ${ink(0.08)}` }}>
      {!paid && (
        <Typography variant="caption" color="text.secondary">
          {strings.ask_usage_more}{" "}
          <Link href={hubApps.siteLink(SUITE_URL, "assistant", "usage_ring")} target="_blank" rel="noopener" underline="always" sx={LINK_SX}>
            {strings.ask_usage_suite_link}
          </Link>
        </Typography>
      )}
      <Typography variant="caption" color="text.secondary">
        {paid ? <HaveSuitePass apps={apps} /> : <Sentence template={strings.ask_usage_bought} link={suitePassStep(apps)} />}
      </Typography>
    </Stack>
  );
}

/**
 * The assistant's usage, like Claude's: a ring just before the privacy link that fills as this hour's or month's
 * allowance is used; it opens a popup with both windows and when they start again. Free sites without any paid
 * Reinvent WP licence also see where to get a bigger allowance.
 */
export default function UsageRing({ usage, apps, paid = false }: { usage: AssistantUsage; apps: HubApp[]; paid?: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const share = ringShare(usage);
  const plan = usage.plan === "pro" ? strings.ask_usage_suite : strings.ask_usage_free;
  return (
    <>
      <Tooltip title={`${strings.ask_usage_title} · ${percent(usage.hour)}`}>
        <ButtonBase
          aria-label={strings.ask_usage_title}
          aria-haspopup="dialog"
          onClick={(event: MouseEvent<HTMLElement>) => setAnchor(event.currentTarget)}
          sx={{ p: 0.5, borderRadius: "50%", "&:hover, &:focus-visible": { bgcolor: ink(0.06) } }}
        >
          <Ring share={share} />
        </ButtonBase>
      </Tooltip>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
        transformOrigin={{ vertical: "bottom", horizontal: "right" }}
        // Above the floating panel (z-index 9989) and its dialogs.
        sx={{ zIndex: 100000 }}
        slotProps={{ paper: { sx: { borderRadius: "14px", width: 300, maxWidth: "calc(100vw - 32px)", p: 2, mt: -1, boxShadow: "0 12px 40px rgba(7, 21, 34, 0.16)" } } }}
      >
        <Stack spacing={1.75}>
          <Typography variant="body2" color="text.secondary">
            {strings.ask_usage_title} · {plan}
          </Typography>
          <WindowRow label={strings.ask_usage_hour} window={usage.hour} />
          <WindowRow label={strings.ask_usage_month} window={usage.month} />
          {usage.images && <WindowRow label={strings.ask_usage_images} window={usage.images} amount={`${usage.images.used} / ${usage.images.limit}`} />}
          {usage.plan === "free" && <FreeSteps apps={apps} paid={paid} />}
        </Stack>
      </Popover>
    </>
  );
}
