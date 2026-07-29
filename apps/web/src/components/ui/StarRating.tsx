import React, { useState } from 'react';
import { Star } from 'lucide-react';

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

  return (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((star) => {
        const isFilled = star <= displayValue;
        const isHovered = !readOnly && hoveredValue !== null && star <= hoveredValue;
        
        let className = "rv-star";
        if (isFilled) className += " rv-star-filled";
        if (isHovered) className += " rv-star-hovered";
        
        return (
          <div
            key={star}
            className={className}
            style={{ 
              cursor: readOnly ? 'default' : 'pointer',
              display: 'flex'
            }}
            onClick={() => handleClick(star)}
            onMouseEnter={() => handleMouseEnter(star)}
            onMouseLeave={handleMouseLeave}
          >
            <Star 
              size={iconSize} 
              fill={isFilled ? "currentColor" : "none"} 
            />
          </div>
        );
      })}
    </div>
  );
}
