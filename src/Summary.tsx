import { Box, ButtonBase, Stack, Tooltip, Typography } from "@mui/material";
import strings from "./strings";
import { hourNow } from "./sun/sun";
import { surface, tokens } from "./sun/tokens";
import type { HubApp, HubData } from "./types";
import { appCounts, firstName, greeting } from "./welcome";

const behavior = (): ScrollBehavior => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

/** Scrolls to the first of these headings the page has. */
const goTo = (ids: string[]) =>
  ids
    .map((id) => document.getElementById(id))
    .find(Boolean)
    ?.scrollIntoView({ behavior: behavior(), block: "start" });

interface StatProps {
  value: number;
  label: string;
  hint: string;
  /** The dot's colour. */
  tone: string;
  /** The heading this number belongs to (the first one on the page). */
  targets: string[];
}

function Stat({ value, label, hint, tone, targets }: StatProps) {
  return (
    <Tooltip title={hint}>
      <ButtonBase
        onClick={() => goTo(targets)}
        sx={{
          alignItems: "flex-start",
          ...surface,
          borderRadius: 2,
          flex: "1 1 104px",
          flexDirection: "column",
          gap: 0.25,
          px: 2,
          py: 1.5,
          textAlign: "left",
          transition: "border-color 150ms ease, transform 150ms ease",
          "&:hover, &:focus-visible": { borderColor: "primary.main", transform: "translateY(-1px)" },
          "@media (prefers-reduced-motion: reduce)": { transition: "none" },
        }}
      >
        <Typography component="span" sx={{ fontSize: "1.9rem", fontVariantNumeric: "tabular-nums", fontWeight: 750, letterSpacing: "-0.03em", lineHeight: 1.1 }}>
          {value}
        </Typography>
        <Stack alignItems="center" component="span" direction="row" spacing={0.75}>
          <Box component="span" sx={{ bgcolor: tone, borderRadius: "50%", flexShrink: 0, height: 8, width: 8 }} />
          <Typography color="text.secondary" component="span" sx={{ fontSize: "0.9rem", fontWeight: 600, whiteSpace: "nowrap" }}>
            {label}
          </Typography>
        </Stack>
      </ButtonBase>
    </Tooltip>
  );
}

/**
 * The top of the dashboard's first column: a greeting by name and time of day, how many apps are working on the
 * site, and the three counts, each a shortcut to its list further down.
 */
export default function Summary({ data, apps }: { data: HubData; apps: HubApp[] }) {
  const { active, off, missing } = appCounts(apps);
  const name = firstName(data.user_name);
  const hello = greeting(hourNow());
  const site = data.site_name?.trim() || strings.this_site;
  return (
    <Box component="section" aria-labelledby="rwp-summary">
      <Typography component="h2" id="rwp-summary" sx={{ fontSize: { xs: "1.5rem", md: "1.75rem" }, fontWeight: 750, letterSpacing: "-0.02em", lineHeight: 1.2 }}>
        {name ? `${hello}, ${name}.` : `${hello}.`}
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 0.5 }} variant="body2">
        {strings.summary_line.replace("%1$d", String(active)).replace("%2$d", String(apps.length)).replace("%3$s", site)}
      </Typography>
      <Stack direction="row" flexWrap="wrap" spacing={1.5} sx={{ mt: 2 }} useFlexGap>
        <Stat hint={strings.summary_active_hint} label={strings.summary_active} targets={["rwp-your-apps"]} tone={tokens.color.success} value={active} />
        <Stat hint={strings.summary_off_hint} label={strings.summary_off} targets={["rwp-your-apps"]} tone={tokens.color.warning} value={off} />
        <Stat hint={strings.summary_missing_hint} label={strings.summary_missing} targets={["rwp-must-have", "rwp-more-apps"]} tone={tokens.color.quiet} value={missing} />
      </Stack>
    </Box>
  );
}
