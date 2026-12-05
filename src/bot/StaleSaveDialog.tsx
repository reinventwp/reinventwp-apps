import { Button, Stack, Typography } from "@mui/material";
import { useSyncExternalStore } from "react";
import strings from "../strings";
import DialogBlur from "./DialogBlur";
import { staleSaveStore } from "./staleFields";

/**
 * The page's own Save, held because a field still shows a value the assistant has since saved (staleFields.ts):
 * reload the page (it then shows the saved values) or save anyway.
 */
export default function StaleSaveDialog() {
  const request = useSyncExternalStore(staleSaveStore.subscribe, staleSaveStore.get, staleSaveStore.get);
  return (
    <DialogBlur title={strings.ask_stale_save_title} open={Boolean(request)} onClose={() => request?.cancel()} closeLabel={strings.ask_dialog_close} maxWidth="xs">
      <Typography variant="body2" color="text.secondary" component="p" data-rwpbot-stale-save="">
        {strings.ask_stale_save_text.replace("%s", request?.what ?? "")}
      </Typography>
      <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ mt: 2.5 }}>
        <Button onClick={() => request?.saveAnyway()}>{strings.ask_stale_save_anyway}</Button>
        <Button variant="contained" disableElevation onClick={() => request?.reload()}>
          {strings.ask_stale_save_reload}
        </Button>
      </Stack>
    </DialogBlur>
  );
}
