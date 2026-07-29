import React, { useState, useRef, KeyboardEvent } from 'react';
import { X } from 'lucide-react';

export function getTagColorClass(tag: string): string {
  let hash = 0;
  for (let i = 0; i < tag.length; i++) {
    hash = tag.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = (Math.abs(hash) % 12) + 1;
  return `rv-tag-spectrum-${index}`;
}

export interface TagInputProps {
  tags: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
  placeholder?: string;
  label?: string;
}

export function TagInput({ tags, onChange, suggestions = [], placeholder = 'Add a tag...', label }: TagInputProps) {
  const [inputValue, setInputValue] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const filteredSuggestions = suggestions.filter(s => 
    s.toLowerCase().includes(inputValue.toLowerCase()) && !tags.includes(s)
  );

  const addTag = (tag: string) => {
    const trimmed = tag.trim();
    if (trimmed && !tags.includes(trimmed)) {
      onChange([...tags, trimmed]);
    }
    setInputValue('');
    setShowSuggestions(false);
  };

  const removeTag = (tagToRemove: string) => {
    onChange(tags.filter(tag => tag !== tagToRemove));
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(inputValue);
    } else if (e.key === 'Backspace' && inputValue === '' && tags.length > 0) {
      const lastTag = tags[tags.length - 1];
      if (lastTag) removeTag(lastTag);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {label && <label className="rv-label">{label}</label>}
      <div className="flex flex-wrap gap-2">
        {tags.map(tag => (
          <span key={tag} className={`rv-tag ${getTagColorClass(tag)}`}>
            {tag}
            <button 
              type="button"
              className="rv-tag-remove"
              aria-label={`Remove tag ${tag}`}
              onClick={() => removeTag(tag)}
            >
              <X size={10} />
            </button>
          </span>
        ))}
      </div>
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          className="rv-input"
          value={inputValue}
          onChange={(e) => {
            setInputValue(e.target.value);
            setShowSuggestions(true);
          }}
          onKeyDown={handleKeyDown}
          onFocus={() => setShowSuggestions(true)}
          onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={showSuggestions && filteredSuggestions.length > 0}
          aria-haspopup="listbox"
        />
        {showSuggestions && inputValue && filteredSuggestions.length > 0 && (
          <div 
            className="absolute z-10 w-full mt-1.5 bg-[var(--surface-5)] border border-[var(--border-strong)] rounded-xl shadow-2xl overflow-hidden backdrop-blur-xl"
            role="listbox"
          >
            {filteredSuggestions.map(suggestion => (
              <div
                key={suggestion}
                role="option"
                aria-selected="false"
                className="px-3.5 py-2.5 cursor-pointer hover:bg-[var(--accent-amber-muted)] hover:text-[var(--accent-amber-hover)] text-[var(--text-secondary)] font-medium text-sm transition-colors"
                onMouseDown={(e) => {
                  e.preventDefault(); // prevent blur
                  addTag(suggestion);
                }}
              >
                {suggestion}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
