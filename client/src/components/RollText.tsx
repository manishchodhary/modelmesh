interface RollTextProps {
  text: string;
  className?: string;
}

export function RollText({ text, className = "" }: RollTextProps) {
  return (
    <span className={`ys-roll-wrap ${className}`}>
      <span className="ys-roll-inner">
        <span>{text}</span>
        <span className="ys-roll-clone" aria-hidden="true">
          {text}
        </span>
      </span>
    </span>
  );
}
