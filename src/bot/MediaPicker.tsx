import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import { Box, Button, ButtonBase, CircularProgress, InputBase, Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import strings from "../strings";
import { NEUTRAL_BORDER } from "../theme";
import DialogBlur from "./DialogBlur";
import { LIBRARY_PAGE, libraryImages, type LibraryImage, type RestGet } from "./siteImages";
import { PAPER, ink } from "./colors";

/**
 * The attach menu's "Choose from Media Library" (run 3, case 59): the site's newest images, searchable; the admin
 * ticks up to `room` and they come with the next message. A retouch question sends them to retouch.
 */
export default function MediaPicker({ open, get, room, onClose, onPick }: { open: boolean; get: RestGet; room: number; onClose: () => void; onPick: (images: LibraryImage[]) => void }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<LibraryImage[] | null>(null);
  const [chosen, setChosen] = useState<LibraryImage[]>([]);
  // Pages read so far; a full last page shows "Show more" (the whole library, not only the newest page).
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setItems(null);
    setPage(1);
    setMore(false);
    void libraryImages(get, query).then((found) => {
      if (!live) return;
      setItems(found);
      setMore(found.length >= LIBRARY_PAGE);
    });
    return () => {
      live = false;
    };
  }, [open, get, query]);

  const showMore = () => {
    const next = page + 1;
    setLoadingMore(true);
    void libraryImages(get, query, next)
      .then((found) => {
        setItems((current) => [...(current ?? []), ...found.filter((item) => !(current ?? []).some((one) => one.id === item.id))]);
        setPage(next);
        setMore(found.length >= LIBRARY_PAGE);
      })
      .finally(() => setLoadingMore(false));
  };
  useEffect(() => {
    if (!open) setChosen([]);
  }, [open]);

  const toggle = (item: LibraryImage) =>
    setChosen((current) => (current.some((one) => one.id === item.id) ? current.filter((one) => one.id !== item.id) : current.length < room ? [...current, item] : current));

  return (
    <DialogBlur title={strings.ask_library_title} open={open} onClose={onClose} closeLabel={strings.ask_dialog_close} maxWidth="sm">
      <Box
        component="form"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(search);
        }}
        sx={{ border: NEUTRAL_BORDER, borderRadius: 2, px: 1.25, py: 0.5, mb: 1.5 }}
      >
        <InputBase fullWidth value={search} onChange={(event) => setSearch(event.target.value)} placeholder={strings.ask_library_search} inputProps={{ "aria-label": strings.ask_library_search }} />
      </Box>
      {items === null ? (
        <Stack alignItems="center" sx={{ py: 4 }}>
          <CircularProgress size={20} />
        </Stack>
      ) : items.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
          {strings.ask_library_none}
        </Typography>
      ) : (
        <Box role="listbox" aria-multiselectable aria-label={strings.ask_library_title} sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 1 }}>
          {items.map((item) => {
            const selected = chosen.some((one) => one.id === item.id);
            return (
              <ButtonBase
                key={item.id}
                role="option"
                aria-selected={selected}
                aria-label={item.title}
                title={item.title}
                onClick={() => toggle(item)}
                sx={{ position: "relative", borderRadius: 1.5, overflow: "hidden", aspectRatio: "1", border: selected ? "2px solid" : NEUTRAL_BORDER, borderColor: selected ? "primary.main" : undefined, bgcolor: ink(0.03) }}
              >
                <Box component="img" src={item.thumb} alt={item.alt || item.title} loading="lazy" sx={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                {selected && <CheckCircleRoundedIcon sx={{ position: "absolute", top: 4, right: 4, fontSize: 20, color: "primary.main", bgcolor: PAPER, borderRadius: "50%" }} />}
              </ButtonBase>
            );
          })}
        </Box>
      )}
      {items !== null && more && (
        <Stack alignItems="center" sx={{ mt: 1.5 }}>
          <Button size="small" onClick={showMore} disabled={loadingMore} data-rwpbot-library-more>
            {loadingMore ? <CircularProgress size={16} /> : strings.ask_library_more}
          </Button>
        </Stack>
      )}
      <Stack direction="row" spacing={1} alignItems="center" justifyContent="flex-end" sx={{ mt: 2 }}>
        <Typography variant="caption" color="text.secondary" sx={{ mr: "auto" }}>
          {strings.ask_library_room.replace("%d", String(room))}
        </Typography>
        <Button onClick={onClose}>{strings.ask_cancel}</Button>
        <Button variant="contained" disableElevation disabled={!chosen.length} onClick={() => onPick(chosen)}>
          {strings.ask_library_add}
        </Button>
      </Stack>
    </DialogBlur>
  );
}
