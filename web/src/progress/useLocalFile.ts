import { useEffect, useState } from "react";
import { useHub } from "./context";
import { readFile } from "./storage";
import type { Attachment } from "./model";

export function useLocalFile(id: string) {
  const { rows } = useHub();
  const entry = rows.find((x): x is Attachment => x.type === "file" && x.key === id);
  const stamp = entry?.stamp;
  const [preview, setPreview] = useState<{ stamp: string; url: string }>();
  useEffect(() => {
    let active = true,
      object = "";
    if (stamp)
      void readFile(id)
        .then((blob) => {
          if (active && blob) {
            object = URL.createObjectURL(blob);
            setPreview({ stamp, url: object });
          }
        })
        .catch(() => {});
    return () => {
      active = false;
      if (object) URL.revokeObjectURL(object);
    };
  }, [id, stamp]);
  return { entry, url: preview?.stamp === stamp ? preview?.url : undefined };
}
