import { useState } from 'react';
import { AnimatedStar } from './animated-icons';

export interface StarRatingProps {
  value: number; // 0-5
  onChange?: (value: number) => void;
  readOnly?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function StarRating({ value, onChange, readOnly = false, size = 'md' }: StarRatingProps) {
  const [hoveredValue, setHoveredValue] = useState<number | null>(null);

  const sizeMap = {
    sm: 14,
    md: 18,
    lg: 22
  };

  const iconSize = sizeMap[size];

  const handleClick = (rating: number) => {
    if (readOnly || !onChange) return;
    if (rating === value) {
      onChange(0);
    } else {
      onChange(rating);
    }
  };

  const handleMouseEnter = (rating: number) => {
    if (!readOnly) setHoveredValue(rating);
  };

  const handleMouseLeave = () => {
    if (!readOnly) setHoveredValue(null);
  };

  const displayValue = hoveredValue !== null ? hoveredValue : value;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (readOnly || !onChange) return;

    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.min(5, value + 1);
      onChange(next);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      const prev = Math.max(0, value - 1);
      onChange(prev);
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(1);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(5);
    }
  };

  return (
    <div 
      className="flex items-center gap-1"
      role={readOnly ? undefined : "radiogroup"}
      aria-label="Rating"
      onKeyDown={handleKeyDown}
      tabIndex={readOnly ? undefined : 0}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const isFilled = star <= displayValue;
        const isHovered = !readOnly && hoveredValue !== null && star <= hoveredValue;
        
        let className = "rv-star";
        if (isFilled) className += " rv-star-filled";
        if (isHovered) className += " rv-star-hovered";
        
        return (
          <button
            key={star}
            type="button"
            className={className}
            disabled={readOnly}
            tabIndex={-1}
            role={readOnly ? undefined : "radio"}
            aria-checked={readOnly ? undefined : star === value}
            aria-label={`${star} star${star > 1 ? 's' : ''}`}
            onClick={() => handleClick(star)}
            onMouseEnter={() => handleMouseEnter(star)}
            onMouseLeave={handleMouseLeave}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              cursor: readOnly ? 'default' : 'pointer'
            }}
          >
            <AnimatedStar 
              size={iconSize} 
              isFilled={isFilled}
              isHovered={isHovered}
            />
          </button>
        );
      })}
    </div>
  );
}
