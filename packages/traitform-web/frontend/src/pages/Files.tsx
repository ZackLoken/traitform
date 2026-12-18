/**
 * Files: the institution's folder, a folder at a time under the filter bar, and the file opened
 * beside it. A picture and text are shown; anything else says it has no preview and offers to be
 * downloaded or its folder opened.
 */
import { File, Folder, HardDrive } from "lucide-react";
import { useEffect, useState } from "react";

import { blob, download, get, Refused } from "../api/request";
import { ROUTES } from "../api/routes";
import type { FileEntry } from "../api/types.generated";
import { useLoaded } from "../api/useLoaded";
import { Row } from "../frame/Row";
import { FILES, go, tell, useWindow } from "../store";
import { Command } from "../ui/Command";
import { type Listed, useFiltered } from "../ui/filter";
import { FilterBar } from "../ui/FilterBar";
import { day, dayKey, OWN, say, several, size, STATES } from "../words";

/** The most of a text file read to show it: provisional, a quarter of a megabyte, which Chromium
 *  read and drew in 269 milliseconds in a window 1280 pixels wide, measured on a laptop. */
const TEXT_BYTES = 256 * 1024;

/** The path of `name` in the folder `folder`, `.` the institution's own. */
const inFolder = (folder: string, name: string): string =>
  folder === "." ? name : `${folder}/${name}`;

/** The folder a path lies in. */
const folderOf = (path: string): string =>
  path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".";

/** What a row is, as the filter bar offers it. */
function kindOf(entry: FileEntry): { id: string; name: string } {
  if (entry.is_store) return { id: "store", name: "Store" };
  if (entry.is_folder) return { id: "folder", name: "Folder" };
  const at = entry.name.lastIndexOf(".");
  const ending = at > 0 ? entry.name.slice(at + 1).toLowerCase() : "";
  return ending ? { id: ending, name: `.${ending}` } : { id: "file", name: "File" };
}

/** The folder's path as steps back to the institution's own. */
function Steps({ folder, home }: { folder: string; home: string }) {
  const parts = folder === "." ? [] : folder.split("/");
  return (
    <nav className="chips steps" aria-label="Folder">
      <button type="button" className="chip" onClick={() => go({ folder: ".", file: null })}>
        {home}
      </button>
      {parts.map((part, at) => (
        <button
          type="button"
          key={at}
          className={`chip ${at === parts.length - 1 ? "on" : ""}`}
          onClick={() => go({ folder: parts.slice(0, at + 1).join("/"), file: null })}
        >
          {part}
        </button>
      ))}
    </nav>
  );
}

/** What the reader holds of the file open: a picture, text, nothing to show, or a refusal. */
type Read =
  | { as: "picture"; url: string }
  | { as: "text"; text: string; cut: boolean }
  | { as: "none" }
  | { as: "lost" }
  | { as: "refused"; says: string };

/** The file `path`, read for the reader. */
function useRead(path: string): Read | null {
  const [read, setRead] = useState<Read | null>(null);
  useEffect(() => {
    let current = true;
    let url: string | null = null;
    setRead(null);
    blob(ROUTES.getFilesRead, { path }, `bytes=0-${TEXT_BYTES - 1}`).then(
      async (got) => {
        if (!current) return;
        if (got.type.startsWith("image/")) {
          const whole = await blob(ROUTES.getFilesRead, { path });
          url = URL.createObjectURL(whole);
          if (current) setRead({ as: "picture", url });
        } else if (got.type.startsWith("text/")) {
          setRead({ as: "text", text: await got.text(), cut: got.size >= TEXT_BYTES });
        } else setRead({ as: "none" });
      },
      (error: unknown) => {
        if (!current) return;
        if (error instanceof Refused && error.status === 404) setRead({ as: "lost" });
        else setRead({ as: "refused", says: tell(error) });
      },
    );
    return () => {
      current = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  return read;
}

/** The file open, with its name, how it is shown, and Download. */
function Reader({ path }: { path: string }) {
  const read = useRead(path);
  const name = path.slice(path.lastIndexOf("/") + 1);
  const openFolder = (
    <Command
      name="Open folder"
      look="chip"
      run={() => go({ folder: folderOf(path), file: null })}
    />
  );
  return (
    <section className="reader" aria-label={name}>
      <div className="head-row">
        <h2 className="grow">{name}</h2>
        <Command
          name="Download"
          look="chip"
          label={`Download ${name}`}
          why={
            read?.as === "lost"
              ? say("File/not_found")
              : read?.as === "refused"
                ? read.says
                : undefined
          }
          run={() => {
            download(ROUTES.getFilesRead, { path }, name).catch((error: unknown) => tell(error));
          }}
        />
      </div>
      {read?.as === "picture" && <img className="shown-picture" src={read.url} alt={name} />}
      {read?.as === "text" && (
        <pre className="paper shown-text">
          {read.text}
          {read.cut && "\n…"}
        </pre>
      )}
      {read?.as === "none" && (
        <div className="none-yet">
          <p>{say("File/cannot be shown here")}</p>
          {openFolder}
        </div>
      )}
      {read?.as === "lost" && (
        <div className="none-yet">
          <p className="warn">{say("File/not_found")}</p>
          {openFolder}
        </div>
      )}
      {read?.as === "refused" && <p className="none-yet warn">{read.says}</p>}
    </section>
  );
}

/** The folder's rows, as the filter bar heads them. */
const FILE_LIST: Listed<FileEntry> = {
  list: "files",
  one: "file",
  many: "files",
  nameOf: (x) => x.name,
  fields: [
    { id: "kind", name: "Kind", valueOf: kindOf },
    {
      id: "edited",
      name: "Edited",
      valueOf: (x) => ({
        id: dayKey(x.changed).slice(0, 7),
        name: day(x.changed).replace(/^\d+ /, ""),
      }),
    },
  ],
};

/** The page. */
export function FilesPage({ folder: home }: { folder: string }) {
  const folder = useWindow((s) => s.here.folder);
  const file = useWindow((s) => s.here.file);
  const listed = useLoaded(() => get<FileEntry[]>(ROUTES.getFiles, { path: folder }), folder);
  const rows = listed.value ?? [];
  const shown = useFiltered(FILE_LIST, rows);
  const files = rows.filter((x) => !x.is_folder && !x.is_store).length;
  const folders = rows.filter((x) => x.is_folder).length;
  const homeName =
    home
      .replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .pop() ?? home;
  return (
    <>
      <Row />
      <main className="page" data-page={FILES}>
        <div className="two even">
          <div className="col">
            <div className="head-row">
              <Steps folder={folder} home={homeName} />
            </div>
            <FilterBar listed={FILE_LIST} rows={rows} />
            {listed.refused && <p className="none-yet warn">{listed.refused}</p>}
            {rows.length > 0 && (
              <div className="file-list">
                {shown.map((x) => {
                  const path = inFolder(folder, x.name);
                  const Icon = x.is_store ? HardDrive : x.is_folder ? Folder : File;
                  return (
                    <button
                      type="button"
                      key={x.name}
                      className={`row ${file === path ? "on" : ""}`}
                      aria-disabled={x.is_store ? true : undefined}
                      data-tip={x.is_store ? x.name : undefined}
                      data-why={x.is_store ? OWN.storeShut : undefined}
                      onClick={() => {
                        if (x.is_store) return;
                        if (x.is_folder) go({ folder: path, file: null });
                        else go({ file: path });
                      }}
                    >
                      <Icon className="i" aria-hidden />
                      <span className="grow">{x.name}</span>
                      <span className="faint">
                        {say("File/changed", { date: [day(x.changed)] })}
                      </span>
                      <span className="n">{x.size === null ? "" : size(x.size)}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {files + folders > 0 && shown.length === rows.length && (
              <p className="faint count-line">
                {[
                  files > 1 ? say("File/many", { n: [files] }) : files && several(files, "file"),
                  folders > 0 && several(folders, OWN.folder),
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            )}
            {listed.value && files + folders === 0 && (
              <div className="none-yet">
                <p>{say("File/none")}</p>
                <p className="faint">{STATES["File/none"].end}</p>
              </div>
            )}
          </div>
          {file && <Reader path={file} />}
        </div>
      </main>
    </>
  );
}
