import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { VideoDetail as VideoDetailType, JsonObject, LibraryConfig, LibraryConfigField, CensorVideoProgress } from '@reference-vault/shared';
import { putClipMetadata, putVideoMetadata, deleteClip, deleteVideo, getVideoDetail, ApiError } from '../../../lib/api';
import { TagInput } from '../../../components/ui/TagInput';
import { StarRating } from '../../../components/ui/StarRating';
import { Input } from '../../../components/ui/Input';
import { Textarea } from '../../../components/ui/Textarea';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { Save, Trash2, CheckCircle2, AlertCircle, Loader2, VideoOff, Shield, X, User, Check } from 'lucide-react';
import { useFeature } from '../../../lib/featuresContext';

interface MetadataPanelProps {
  rootPath: string;
  video: VideoDetailType;
  selectedMediaPath: string;
  globalTags: string[];
  globalArtists?: string[];
  onUpdateVideoDetail(updatedVideo: VideoDetailType): void;
  onDeleteVideo(): void;
  onSelectMainVideo(): void;
  libraryConfig?: LibraryConfig;
  onCensorClip?: () => void;
  isCensoringClip?: boolean;
  censorProgress?: CensorVideoProgress | null;
  className?: string;
  onClose?: () => void;
}

function extractTags(metadata?: JsonObject): string[] {
  if (!metadata) return [];
  const tags = metadata.tags;
  if (typeof tags === 'string') return [tags];
  if (Array.isArray(tags)) return tags.filter((t): t is string => typeof t === 'string');
  return [];
}

// ─── Google Maps Style Artist Autocomplete ─────────────────────────────────────

interface ArtistAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  suggestions: string[];
  label?: string;
  placeholder?: string;
}

function ArtistAutocomplete({
  value,
  onChange,
  suggestions,
  label = 'Artist / Creator',
  placeholder = 'Director, Animator, Studio...',
}: ArtistAutocompleteProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const filteredSuggestions = useMemo(() => {
    const q = value.toLowerCase().trim();
    if (!q) return suggestions;
    return suggestions.filter((s) => s.toLowerCase().includes(q));
  }, [suggestions, value]);

  // Click outside to close dropdown
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelect = (artistName: string) => {
    onChange(artistName);
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        setIsOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev < filteredSuggestions.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : filteredSuggestions.length - 1
      );
    } else if (e.key === 'Enter') {
      if (highlightedIndex >= 0 && highlightedIndex < filteredSuggestions.length) {
        e.preventDefault();
        const selected = filteredSuggestions[highlightedIndex];
        if (selected) {
          handleSelect(selected);
        }
      } else {
        setIsOpen(false);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="space-y-1 relative">
      {label && <label className="rv-label">{label}</label>}
      <div className="relative">
        <div className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)] pointer-events-none">
          <User className="h-4 w-4" />
        </div>
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
            setHighlightedIndex(-1);
          }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="rv-input w-full pl-9 pr-8"
          role="combobox"
          aria-expanded={isOpen && filteredSuggestions.length > 0}
          aria-autocomplete="list"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              inputRef.current?.focus();
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
            title="Clear artist"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Google Maps Style Suggestions Dropdown */}
      {isOpen && filteredSuggestions.length > 0 && (
        <div
          className="absolute z-50 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-xl bg-[var(--surface-3)] border border-[var(--border-default)] shadow-2xl backdrop-blur-xl py-1 text-xs animate-[rv-fade-in_0.15s_ease-out]"
          role="listbox"
        >
          <div className="px-3 py-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-ghost)] border-b border-[var(--border-subtle)] mb-1">
            Existing Artists in Vault ({filteredSuggestions.length})
          </div>
          {filteredSuggestions.map((item, idx) => {
            const isHighlighted = idx === highlightedIndex;
            const isExactMatch = item.toLowerCase() === value.toLowerCase();
            return (
              <div
                key={item}
                role="option"
                aria-selected={isExactMatch}
                onClick={() => handleSelect(item)}
                onMouseEnter={() => setHighlightedIndex(idx)}
                className={`px-3 py-2 cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                  isHighlighted
                    ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                    : isExactMatch
                    ? 'bg-[var(--accent-muted)] text-[var(--accent)] font-semibold'
                    : 'text-[var(--text-primary)] hover:bg-[var(--surface-4)]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 ${
                      isHighlighted
                        ? 'bg-black/20 text-current'
                        : 'bg-[var(--surface-2)] text-[var(--accent)]'
                    }`}
                  >
                    <User className="h-3 w-3" />
                  </div>
                  <span className="font-medium truncate">{item}</span>
                </div>
                {isExactMatch && !isHighlighted && (
                  <span className="text-[10px] font-mono text-[var(--accent)] px-1.5 py-0.5 rounded bg-[var(--surface-2)]">
                    Selected
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function MetadataPanel({
  rootPath,
  video,
  selectedMediaPath,
  globalTags,
  globalArtists,
  onUpdateVideoDetail,
  onDeleteVideo,
  onSelectMainVideo,
  libraryConfig,
  onCensorClip,
  isCensoringClip,
  censorProgress,
  className = '',
  onClose,
}: MetadataPanelProps) {
  const isMainVideo = selectedMediaPath === video.mainVideoPath;

  const activeClip = useMemo(() => {
    return video.clips.find((c) => c.mediaPath === selectedMediaPath);
  }, [video.clips, selectedMediaPath]);

  const currentMetadata = isMainVideo ? video.metadata : activeClip?.metadata;

  // Fields configuration
  const configuredFields = useMemo(() => {
    const fieldType = isMainVideo ? 'video' : 'clip';
    return libraryConfig?.fields.filter((f: LibraryConfigField) => f.type === fieldType) ?? [];
  }, [libraryConfig, isMainVideo]);

  const censoringEnabled = useFeature("censoring");

  // Form State
  const [title, setTitle] = useState<string>('');
  const [tags, setTags] = useState<string[]>([]);
  const [artist, setArtist] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [rating, setRating] = useState<number>(0);
  const [structuredFields, setStructuredFields] = useState<Record<string, string | string[]>>({});

  // Auto-save & status state
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [deleteMode, setDeleteMode] = useState<'mainOnly' | 'entireVideo' | 'standard'>('standard');
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isInitialMount = useRef(true);

  // Suggestions for TagInput
  const allLibraryTags = useMemo(() => {
    const set = new Set<string>();
    video.clips.forEach((c) => extractTags(c.metadata).forEach((tag) => set.add(tag)));
    extractTags(video.metadata).forEach((tag) => set.add(tag));
    return Array.from(set).sort();
  }, [video]);

  const tagSuggestions = useMemo(() => {
    return Array.from(new Set([...allLibraryTags, ...globalTags])).sort();
  }, [allLibraryTags, globalTags]);

  // Suggestions for Artist Autocomplete
  const allLibraryArtists = useMemo(() => {
    const set = new Set<string>();
    if (typeof video.metadata?.artist === 'string' && video.metadata.artist.trim()) {
      set.add(video.metadata.artist.trim());
    }
    video.clips.forEach((c) => {
      const a = c.metadata?.artist;
      if (typeof a === 'string' && a.trim()) {
        set.add(a.trim());
      }
    });
    (globalArtists || []).forEach((a) => {
      if (typeof a === 'string' && a.trim()) set.add(a.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [video, globalArtists]);

  // Initialize state when target video/clip changes
  useEffect(() => {
    isInitialMount.current = true;
    const meta = currentMetadata;
    setTitle(String(meta?.title ?? ''));
    setTags(extractTags(meta));
    setArtist(String(meta?.artist ?? ''));
    setNotes(String(meta?.notes ?? ''));
    setRating(Number(meta?.rating ?? 0));

    const initialFields: Record<string, string | string[]> = {};
    configuredFields.forEach((field: LibraryConfigField) => {
      const val = meta?.[field.name];
      if (val !== undefined) {
        initialFields[field.name] = field.isMulti
          ? (Array.isArray(val) ? (val as string[]) : [String(val)])
          : String(val);
      } else {
        initialFields[field.name] = field.isMulti ? [] : '';
      }
    });
    setStructuredFields(initialFields);
    setSaveStatus('idle');
    setErrorMessage(null);
  }, [selectedMediaPath, currentMetadata, configuredFields]);

  // Save metadata implementation
  const saveMetadata = async (
    newTags = tags,
    newArtist = artist,
    newNotes = notes,
    newRating = rating,
    newStructured = structuredFields,
    newTitle = title
  ) => {
    setSaveStatus('saving');
    setErrorMessage(null);

    const newMeta: JsonObject = {
      ...(currentMetadata || {}),
      tags: newTags,
    };

    if (newNotes) newMeta.notes = newNotes;
    else delete newMeta.notes;

    if (newRating > 0) newMeta.rating = newRating;
    else delete newMeta.rating;

    if (isMainVideo) {
      if (newTitle && newTitle.trim()) newMeta.title = newTitle.trim();
      else delete newMeta.title;

      if (newArtist) newMeta.artist = newArtist;
      else delete newMeta.artist;
    }

    configuredFields.forEach((field: LibraryConfigField) => {
      const val = newStructured[field.name];
      if (field.isMulti) {
        const arr = Array.isArray(val) ? val : [];
        if (arr.length > 0) newMeta[field.name] = arr;
        else delete newMeta[field.name];
      } else {
        const str = typeof val === 'string' ? val : '';
        if (str) newMeta[field.name] = str;
        else delete newMeta[field.name];
      }
    });

    try {
      if (isMainVideo) {
        const response = await putVideoMetadata({
          rootPath,
          videoRelativePath: video.relativePath,
          metadata: newMeta,
        });
        onUpdateVideoDetail({
          ...video,
          metadata: response.metadata,
        });
      } else if (activeClip) {
        const response = await putClipMetadata({
          rootPath,
          videoRelativePath: video.relativePath,
          clipMediaPath: activeClip.mediaPath,
          metadata: newMeta,
        });

        const updatedClips = video.clips.map((c) =>
          c.mediaPath === activeClip.mediaPath ? { ...c, metadata: response.metadata } : c
        );

        onUpdateVideoDetail({
          ...video,
          clips: updatedClips,
        });
      }

      setSaveStatus('saved');
      setTimeout(() => {
        setSaveStatus((s) => (s === 'saved' ? 'idle' : s));
      }, 2500);
    } catch (err) {
      setSaveStatus('error');
      setErrorMessage(err instanceof ApiError ? err.message : 'Failed to save metadata');
    }
  };

  // Debounced auto-save on input changes
  const triggerAutoSave = (
    nextTags = tags,
    nextArtist = artist,
    nextNotes = notes,
    nextRating = rating,
    nextStructured = structuredFields,
    nextTitle = title
  ) => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    setSaveStatus('saving');
    debounceTimerRef.current = setTimeout(() => {
      saveMetadata(nextTags, nextArtist, nextNotes, nextRating, nextStructured, nextTitle);
    }, 700);
  };

  // Delete clip / video handler
  const handleDelete = async () => {
    setIsConfirmingDelete(false);
    setSaveStatus('saving');

    try {
      if (deleteMode === 'mainOnly') {
        await deleteVideo({
          rootPath,
          videoRelativePath: video.relativePath,
          deleteMainVideoOnly: true,
        });
        const fresh = await getVideoDetail({ rootPath, videoRelativePath: video.relativePath });
        onUpdateVideoDetail(fresh.video);
        setSaveStatus('saved');
      } else if (isMainVideo || deleteMode === 'entireVideo') {
        await deleteVideo({
          rootPath,
          videoRelativePath: video.relativePath,
        });
        onDeleteVideo();
      } else if (activeClip) {
        await deleteClip({
          rootPath,
          videoRelativePath: video.relativePath,
          clipMediaPath: activeClip.mediaPath,
        });
        const fresh = await getVideoDetail({ rootPath, videoRelativePath: video.relativePath });
        onUpdateVideoDetail(fresh.video);
        onSelectMainVideo();
      }
    } catch (err) {
      setSaveStatus('error');
      setErrorMessage(err instanceof ApiError ? err.message : 'Failed to delete');
    }
  };

  return (
    <div className={`flex flex-col gap-4 p-4 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-2)] ${className}`}>
      {/* Header & Status Indicator */}
      <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-3">
        <div className="min-w-0 flex-1 pr-2">
          <span className="font-mono text-[0.62rem] uppercase tracking-widest text-[var(--color-accent)] font-semibold">
            {isMainVideo ? 'Video Details' : `Clip Details (${activeClip?.mediaPath.split('/').pop()})`}
          </span>
          <h3 className="text-sm font-semibold text-[var(--color-text-primary)] truncate">
            {isMainVideo
              ? (typeof video.metadata?.title === 'string' ? video.metadata.title : video.relativePath.split('/').pop())
              : 'Clip Details'}
          </h3>
        </div>

        {/* Auto-save Status Pill & Close Button */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 font-mono text-[0.68rem]">
            {saveStatus === 'saving' && (
              <span className="inline-flex items-center gap-1 text-[var(--color-accent)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Saving...</span>
              </span>
            )}
            {saveStatus === 'saved' && (
              <span className="inline-flex items-center gap-1 text-[var(--color-success)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Auto-saved ✓</span>
              </span>
            )}
            {saveStatus === 'error' && (
              <span className="inline-flex items-center gap-1 text-[var(--color-danger)]">
                <AlertCircle className="h-3.5 w-3.5" />
                <span>Error saving</span>
              </span>
            )}
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition cursor-pointer"
              title="Close panel"
              aria-label="Close panel"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {errorMessage && (
        <div className="p-2 rounded-lg bg-[var(--color-danger-bg)] text-[var(--color-danger)] text-xs font-mono">
          {errorMessage}
        </div>
      )}

      <div className="space-y-4">
        {/* Video Title (Video Level Only) */}
        {isMainVideo && (
          <Input
            label="Video Title"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              triggerAutoSave(tags, artist, notes, rating, structuredFields, e.target.value);
            }}
            placeholder="Custom title for this video reference..."
          />
        )}

        {/* Rating */}
        <div className="space-y-1">
          <label className="rv-label">Rating</label>
          <StarRating
            value={rating}
            onChange={(r) => {
              setRating(r);
              triggerAutoSave(tags, artist, notes, r, structuredFields);
            }}
            size="md"
          />
        </div>

        {/* Inline Tags Input */}
        <TagInput
          tags={tags}
          onChange={(newTags) => {
            setTags(newTags);
            triggerAutoSave(newTags, artist, notes, rating, structuredFields);
          }}
          suggestions={tagSuggestions}
          placeholder="Type tag & press Enter..."
          label="Tags"
        />

        {/* Artist / Creator with Google Maps Style Autocomplete Dropdown (Video Level Only) */}
        {isMainVideo && (
          <ArtistAutocomplete
            value={artist}
            onChange={(newArtist) => {
              setArtist(newArtist);
              triggerAutoSave(tags, newArtist, notes, rating, structuredFields);
            }}
            suggestions={allLibraryArtists}
          />
        )}

        {/* Custom Configured Library Fields */}
        {configuredFields.map((field) => (
          <div key={field.name} className="space-y-1.5">
            <label className="rv-label">{field.name}</label>
            {field.isMulti ? (
              <div className="flex flex-wrap gap-1.5">
                {field.values.map((val) => {
                  const selectedArr = (structuredFields[field.name] as string[] ?? []);
                  const isSelected = selectedArr.includes(val);
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        const nextArr = isSelected
                          ? selectedArr.filter((item) => item !== val)
                          : [...selectedArr, val];
                        const nextStruct = { ...structuredFields, [field.name]: nextArr };
                        setStructuredFields(nextStruct);
                        triggerAutoSave(tags, artist, notes, rating, nextStruct);
                      }}
                      className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                        isSelected
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--accent-text)] shadow-xs'
                          : 'border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--color-text-secondary)] hover:bg-[var(--surface-4)]'
                      }`}
                    >
                      {val}
                    </button>
                  );
                })}
              </div>
            ) : (
              <select
                value={(structuredFields[field.name] as string) || ''}
                onChange={(e) => {
                  const nextStruct = { ...structuredFields, [field.name]: e.target.value };
                  setStructuredFields(nextStruct);
                  triggerAutoSave(tags, artist, notes, rating, nextStruct);
                }}
                className="rv-input w-full"
              >
                <option value="">Select {field.name}...</option>
                {field.values.map((val) => (
                  <option key={val} value={val} className="bg-[var(--surface-3)] text-[var(--color-text-primary)]">
                    {val}
                  </option>
                ))}
              </select>
            )}
          </div>
        ))}

        {/* Notes Textarea */}
        <Textarea
          label="Notes & Annotations"
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            triggerAutoSave(tags, artist, e.target.value, rating, structuredFields);
          }}
          placeholder="Add camera movement notes, frame references..."
          rows={3}
        />
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between border-t border-[var(--border-default)] pt-3 mt-2 gap-2">
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => saveMetadata(tags, artist, notes, rating, structuredFields)}
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save Now</span>
          </Button>

          {censoringEnabled && onCensorClip && (
            <Button
              variant="secondary"
              size="sm"
              disabled={isCensoringClip}
              onClick={onCensorClip}
              className="border-cyan-500/40 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20"
              title="Run AI censor detection on this video/clip"
            >
              {isCensoringClip ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Censoring ({(censorProgress?.percent || 0).toFixed(0)}%)...</span>
                </>
              ) : (
                <>
                  <Shield className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Censor</span>
                </>
              )}
            </Button>
          )}
        </div>

        {/* Censor mini-progressbar if active */}
        {censoringEnabled && isCensoringClip && censorProgress && (
          <div className="w-full mt-2 p-2.5 rounded-xl bg-cyan-950/40 border border-cyan-500/30 text-xs font-mono space-y-1.5 animate-[rv-fade-up_0.2s_ease-out]">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-cyan-300 font-semibold uppercase flex items-center gap-1.5">
                <Loader2 className="h-3 w-3 animate-spin text-cyan-400" />
                {censorProgress.phase || 'Processing'}
              </span>
              <span className="text-slate-300 font-bold">
                {(censorProgress.percent || 0).toFixed(1)}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-black/60 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-amber-400 transition-all duration-200"
                style={{ width: `${Math.max(3, Math.min(100, censorProgress.percent || 0))}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span>Frame {censorProgress.currentFrame}/{censorProgress.totalFrames || '?'}</span>
              <span>{censorProgress.fps ? `${censorProgress.fps.toFixed(1)} fps` : ''}</span>
            </div>
          </div>
        )}

        {isMainVideo && video.hasMainVideo !== false ? (
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 text-xs"
              onClick={() => {
                setDeleteMode('mainOnly');
                setIsConfirmingDelete(true);
              }}
              title="Delete source video to free up storage space while keeping all clips"
            >
              <VideoOff className="h-3.5 w-3.5 text-rose-400" />
              <span>Delete Source Video</span>
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                setDeleteMode('entireVideo');
                setIsConfirmingDelete(true);
              }}
              title="Delete video and all clips"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete All</span>
            </Button>
          </div>
        ) : (
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              setDeleteMode('standard');
              setIsConfirmingDelete(true);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete {isMainVideo ? 'Video' : 'Clip'}</span>
          </Button>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      <Dialog
        open={isConfirmingDelete}
        onClose={() => setIsConfirmingDelete(false)}
        title={
          deleteMode === 'mainOnly'
            ? 'Delete Source Video File?'
            : `Delete ${isMainVideo || deleteMode === 'entireVideo' ? 'Entire Video' : 'Clip'}?`
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--color-text-secondary)]">
            {deleteMode === 'mainOnly'
              ? 'Are you sure you want to delete the source video file? This will free up storage space. All your clips, custom details, preview images, and tags will remain preserved.'
              : `Are you sure you want to delete this ${
                  isMainVideo || deleteMode === 'entireVideo' ? 'video and all clips' : 'clip'
                }? This operation cannot be undone.`}
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => setIsConfirmingDelete(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={handleDelete}
            >
              {deleteMode === 'mainOnly' ? 'Yes, Delete Source Video' : 'Yes, Delete'}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
