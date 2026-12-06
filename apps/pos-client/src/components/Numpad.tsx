type NumpadProps = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
};

export function Numpad({ value, onChange, disabled = false }: NumpadProps) {
  const append = (key: string) => {
    if (key === "back") {
      onChange(value.slice(0, -1) || "0");
      return;
    }
    if (value === "0") {
      onChange(key === "00" ? "0" : key);
      return;
    }
    onChange(`${value}${key}`);
  };

  return (
    <div className="keys">
      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((key) => (
        <button
          key={key}
          type="button"
          className="key"
          onClick={() => append(key)}
          disabled={disabled}
        >
          {key}
        </button>
      ))}
      <button type="button" className="key" onClick={() => append("00")} disabled={disabled}>
        00
      </button>
      <button type="button" className="key" onClick={() => append("0")} disabled={disabled}>
        0
      </button>
      <button type="button" className="key" onClick={() => append("back")} disabled={disabled}>
        Hapus
      </button>
    </div>
  );
}
