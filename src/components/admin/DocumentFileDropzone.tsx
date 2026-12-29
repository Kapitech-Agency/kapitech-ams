import React, { useRef, useState } from 'react';
import { FileText, UploadCloud, X } from 'lucide-react';
import Button from '../ui/Button';

interface DocumentFileDropzoneProps {
  slug: string;
  inputSlug: string;
  browseSlug: string;
  accept: string;
  file: File | null;
  fileSizeLabel?: string;
  error?: string | null;
  disabled?: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
}

/** One file-selection surface for the library and the upload drawer.
 * A dropped/browsed file only becomes a local draft; saving is owned by the parent form.
 */
export const DocumentFileDropzone: React.FC<DocumentFileDropzoneProps> = ({
  slug, inputSlug, browseSlug, accept, file, fileSizeLabel, error, disabled=false, onPick, onRemove,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragActive, setDragActive] = useState(false);
  const [selectionError, setSelectionError] = useState<string|null>(null);

  const selectFiles = (files: FileList | null) => {
    if (disabled || !files?.length) return;
    if (files.length!==1) {
      setSelectionError('Choose one file at a time.');
      return;
    }
    setSelectionError(null);
    onPick(files[0]);
  };

  return <div className="ams-file-drop-field" data-ams-feature-slug={slug}>
    <div
      role="group"
      aria-label="File drop zone"
      aria-disabled={disabled||undefined}
      className="ams-file-dropzone"
      data-drag-active={dragActive&&!disabled}
      data-invalid={Boolean(error||selectionError)}
      onDragEnter={(event) => {
        event.preventDefault();
        if (disabled) return;
        dragDepth.current+=1;
        setDragActive(true);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) event.dataTransfer.dropEffect='copy';
      }}
      onDragLeave={(event) => {
        event.preventDefault();
        dragDepth.current=Math.max(0,dragDepth.current-1);
        if (!dragDepth.current) setDragActive(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        dragDepth.current=0;
        setDragActive(false);
        selectFiles(event.dataTransfer.files);
      }}
    >
      <span className="ams-file-dropzone-icon" aria-hidden="true"><UploadCloud size={22}/></span>
      <div className="ams-file-dropzone-copy">
        <strong>{dragActive&&!disabled?'Release to select file':'Drag and drop a file here'}</strong>
        <p>PDF, office, images, ZIP or text · Up to 25 MB</p>
      </div>
      <input ref={inputRef} id={inputSlug} data-ams-slug={inputSlug} type="file" accept={accept}
        className="sr-only" aria-label="Choose document file" tabIndex={-1} disabled={disabled}
        onChange={(event)=>{selectFiles(event.currentTarget.files); event.currentTarget.value='';}}/>
      <Button type="button" variant="secondary" disabled={disabled} onClick={()=>inputRef.current?.click()} data-ams-slug={browseSlug}>{file?'Replace file':'Browse files'}</Button>
    </div>
    {file&&<div className="ams-file-dropzone-selection" role="status">
      <span className="ams-file-dropzone-selected-icon" aria-hidden="true"><FileText size={17}/></span>
      <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-fg" title={file.name}>{file.name}</p><p className="text-[11px] text-muted">{fileSizeLabel} · Selected, not uploaded</p></div>
      <button type="button" disabled={disabled} className="ams-table-action" title="Remove selected file" aria-label="Remove selected file" onClick={()=>{setSelectionError(null);onRemove();}}><X size={15}/></button>
    </div>}
    {(selectionError||error)&&<p role="alert" className="text-xs text-danger">{selectionError||error}</p>}
  </div>;
};
