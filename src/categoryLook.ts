import ArticleRoundedIcon from "@mui/icons-material/ArticleRounded";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import CategoryRoundedIcon from "@mui/icons-material/CategoryRounded";
import GridViewRoundedIcon from "@mui/icons-material/GridViewRounded";
import ImageRoundedIcon from "@mui/icons-material/ImageRounded";
import LocalFireDepartmentRoundedIcon from "@mui/icons-material/LocalFireDepartmentRounded";
import SpeedRoundedIcon from "@mui/icons-material/SpeedRounded";

interface CategoryLook {
  Icon: typeof CategoryRoundedIcon;
  /** The icon's colour on a light ground, and on a dark one. */
  onLight: string;
  onDark: string;
}

/** An icon and its colour per category of the catalog (operator, 2 Jan 2027). "" is the "All" chip. */
const LOOKS: Partial<Record<string, CategoryLook>> = {
  "": { Icon: GridViewRoundedIcon, onLight: "#495057", onDark: "#E9ECEF" },
  Popular: { Icon: LocalFireDepartmentRoundedIcon, onLight: "#D9480F", onDark: "#FFA94D" },
  Content: { Icon: ArticleRoundedIcon, onLight: "#0B7285", onDark: "#3BC9DB" },
  AI: { Icon: AutoAwesomeRoundedIcon, onLight: "#7C3AED", onDark: "#C4B5FD" },
  Media: { Icon: ImageRoundedIcon, onLight: "#C2255C", onDark: "#FAA2C1" },
  Performance: { Icon: SpeedRoundedIcon, onLight: "#2B8A3E", onDark: "#8CE99A" },
};

/** A category the catalog gets later, until it has its own icon here. */
const OTHER: CategoryLook = { Icon: CategoryRoundedIcon, onLight: "#495057", onDark: "#E9ECEF" };

export const categoryLook = (category: string): CategoryLook => LOOKS[category] ?? OTHER;
