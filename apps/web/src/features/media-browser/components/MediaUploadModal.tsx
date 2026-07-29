import React, { useState, useRef } from "react";
import { Dialog, Button } from "../../../components/ui";
import { uploadMediaFile, ApiError } from "../../../lib/api";
import { UploadCloud, CheckCircle, AlertCircle, Loader2 } from "lucide-react";

interface MediaUploadModalProps {
  isOpen: boolean;
  rootPath: string;
  onClose: () => void;
  onUploadSuccess: () => void;
}

export function MediaUploadModal({
  isOpen,
  rootPath,
  onClose,
  onUploadSuccess,
}: MediaUploadModalProps) {
  const [dragOver, setDragOver] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadIndex, setUploadIndex] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successCount, setSuccessCount] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const supportedExts = [".gif", ".mp4", ".webm", ".mov", ".jpg", ".jpeg", ".png", ".webp", ".avif"];

  function handleFileSelect(files: FileList | null) {
    if (!files || files.length === 0) return;
    const valid: File[] = [];
    const invalidNames: string[] = [];

    Array.from(files).forEach((f) => {
      const ext = f.name.substring(f.name.lastIndexOf(".")).toLowerCase();
      if (supportedExts.includes(ext)) {
        valid.push(f);
      } else {
        invalidNames.push(f.name);
      }
    });

    if (invalidNames.length > 0) {
      setErrorMsg(`Skipped unsupported files: ${invalidNames.join(", ")}`);
    } else {
      setErrorMsg(null);
    }

    setSelectedFiles(valid);
  }

  async function handleStartUpload() {
    if (selectedFiles.length === 0 || !rootPath) return;
    setIsUploading(true);
    setErrorMsg(null);
    setSuccessCount(0);

    let count = 0;
    for (let i = 0; i < selectedFiles.length; i++) {
      setUploadIndex(i);
      const file = selectedFiles[i]!;
      try {
        await uploadMediaFile(rootPath, file.name, file);
        count++;
      } catch (err) {
        setErrorMsg(
          err instanceof ApiError
            ? `Upload failed for ${file.name}: ${err.message}`
            : `Failed uploading ${file.name}`
        );
        setIsUploading(false);
        return;
      }
    }

    setSuccessCount(count);
    setIsUploading(false);
    setSelectedFiles([]);
    onUploadSuccess();
  }

  return (
    <Dialog open={isOpen} onClose={onClose} title="Upload Media Reference">
      <div className="space-y-6">
        <p className="text-xs font-mono text-white/50">
          Upload GIFs, images, or video reference loops to active root: <span className="text-amber-400 font-bold">{rootPath.split("/").pop()}</span>
        </p>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFileSelect(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center gap-3 cursor-pointer transition-all ${
            dragOver
              ? "border-amber-400 bg-amber-500/10"
              : "border-white/15 bg-surface-2 hover:border-white/30"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,video/*,.gif"
            className="hidden"
            onChange={(e) => handleFileSelect(e.target.files)}
          />

          <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <UploadCloud className="w-6 h-6" />
          </div>

          <div className="text-center">
            <p className="text-sm font-semibold text-white">
              Drag & drop files here or click to browse
            </p>
            <p className="text-xs font-mono text-white/40 mt-1">
              Supports GIFs, MP4, WEBM, JPG, PNG, WEBP, AVIF
            </p>
          </div>
        </div>

        {/* Selected Files List */}
        {selectedFiles.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono text-white/60">
              <span>Selected Files ({selectedFiles.length})</span>
              <button
                onClick={() => setSelectedFiles([])}
                className="text-amber-400 hover:underline"
              >
                Clear
              </button>
            </div>
            <div className="max-h-36 overflow-y-auto space-y-1 bg-surface-1 p-2 rounded-lg border border-white/10">
              {selectedFiles.map((f, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between text-xs font-mono py-1 px-2 text-white/80 rounded bg-white/5"
                >
                  <span className="truncate flex-1 mr-2">{f.name}</span>
                  <span className="text-white/40">{(f.size / (1024 * 1024)).toFixed(1)} MB</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Upload Status / Error */}
        {isUploading && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono text-amber-400">
              <span className="flex items-center gap-1.5">
                <Loader2 className="w-4 h-4 animate-spin" />
                Uploading file {uploadIndex + 1} of {selectedFiles.length}...
              </span>
            </div>
            <div className="w-full bg-white/10 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-amber-400 h-full transition-all duration-300"
                style={{ width: `${((uploadIndex + 1) / selectedFiles.length) * 100}%` }}
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-mono">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successCount > 0 && !isUploading && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-mono">
            <CheckCircle className="w-4 h-4 shrink-0" />
            <span>Successfully uploaded {successCount} media files!</span>
          </div>
        )}

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button variant="ghost" onClick={onClose} disabled={isUploading}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={handleStartUpload}
            disabled={selectedFiles.length === 0 || isUploading}
          >
            Upload {selectedFiles.length > 0 ? `(${selectedFiles.length})` : ""}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
