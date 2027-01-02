import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import { Box, Button, Typography } from "@mui/material";
import hubApps from "../apps";
import strings from "../strings";
import { tokens } from "../sun/tokens";
import SilkBackdrop from "./SilkBackdrop";
import SuiteHeroStory, { ROOMY } from "./SuiteHeroStory";
import suiteTone from "./suiteTone";

/** The Suite Pass page on reinventwp.com. */
const SUITE_URL = "https://reinventwp.com/suite";

/**
 * The Suite Pass offer as a low strip, so the person's own apps stay in view (operator, 2 Jan 2027): the headline and one
 * button on the left, the looping story (a new PRO plugin joins the pass, the price stays) on frosted glass on the right,
 * over the silk waves that follow the pointer. A narrow strip shows the price without the plugins. The light of the hour lies on the silk, which turns to bronze after dark. Shown only on sites without a paid licence.
 */
export default function SuitePassCard() {
  const { color } = suiteTone;
  return (
    <Box
      component="section"
      aria-labelledby="rwp-suite-title"
      sx={{
        border: `1px solid ${color.line}`,
        borderRadius: 2,
        boxShadow: tokens.sun.shadow,
        containerType: "inline-size",
        isolation: "isolate",
        overflow: "hidden",
        position: "relative",
      }}
    >
      <Box sx={{ borderRadius: "inherit", inset: 0, position: "absolute", zIndex: -1 }}>
        <SilkBackdrop />
        <Box sx={{ backgroundColor: color.shade, inset: 0, mixBlendMode: "multiply", position: "absolute" }} />
        <Box sx={{ backgroundAttachment: "fixed", backgroundImage: tokens.sun.pool, borderRadius: "inherit", boxShadow: tokens.sun.rim, inset: 0, position: "absolute" }} />
      </Box>

      <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 2, justifyContent: "space-between", p: 2, [ROOMY]: { pl: 3 } }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography component="p" sx={{ color: color.eyebrow, fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>
            {strings.suite_eyebrow}
          </Typography>
          <Typography
            id="rwp-suite-title"
            component="h2"
            // The title's line break is a "\n" in the string.
            sx={{ color: color.brown, fontSize: "1.4rem", fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.25, mt: 0.25, whiteSpace: "pre-line" }}
          >
            {strings.suite_title}
          </Typography>
          <Button
            disableElevation
            variant="contained"
            href={hubApps.siteLink(SUITE_URL, "apps_hub", "suite_pass")}
            target="_blank"
            rel="noopener"
            endIcon={<ArrowForwardRoundedIcon />}
            sx={{ ...suiteTone.button, fontWeight: 700, mt: 1.5, px: 2.5 }}
          >
            {strings.suite_cta}
          </Button>
        </Box>

        {/* The story on frosted glass over the silk, as on /suite. */}
        <Box
          sx={{
            backdropFilter: "blur(18px) saturate(1.15)",
            bgcolor: color.glass,
            border: `1px solid ${color.glassEdge}`,
            boxShadow: "0 8px 24px rgba(61, 42, 20, 0.14)",
            p: 1.5,
            [ROOMY]: { px: 2 },
          }}
        >
          <SuiteHeroStory />
        </Box>
      </Box>
    </Box>
  );
}
