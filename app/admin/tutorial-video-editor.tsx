import { useState } from "react";
import { tutorialVideoLabel } from "../service-tutorial";

export function TutorialVideoEditor({ id, title, value, disabled, uploading, onUpload, onRemove }: {
  id: string;
  title: string;
  value: string;
  disabled: boolean;
  uploading: boolean;
  onUpload: (files: FileList) => void;
  onRemove: () => void;
}) {
  const [dragging, setDragging] = useState(false);
  return <fieldset className="admin-tutorial-video">
    <legend>{title}</legend>
    <p role="status">{uploading ? "Enviando vídeo…" : tutorialVideoLabel(value) || "Nenhum vídeo selecionado."}</p>
    <div
      className={`admin-tutorial-drop${dragging ? " is-dragging" : ""}`}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = disabled ? "none" : "copy";
        if (!disabled) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (!disabled && event.dataTransfer.files.length) onUpload(event.dataTransfer.files);
      }}
    >
      <label htmlFor={id}>Arraste um vídeo aqui ou selecione um arquivo</label>
      <input id={id} type="file" accept="video/mp4,video/webm,.mp4,.webm" aria-describedby={`${id}-formats`} disabled={disabled} onChange={(event) => {
        const files = event.currentTarget.files;
        if (files?.length) onUpload(files);
        event.currentTarget.value = "";
      }} />
      <small id={`${id}-formats`}>MP4 ou WebM, até 25 MB.</small>
    </div>
    {value && <button type="button" disabled={disabled} onClick={onRemove}>Remover vídeo</button>}
  </fieldset>;
}
