import type { FocusEvent } from 'react';
import { applyRussianTypography } from '@/application/text/russianTypography';
import { ProseTextarea } from '@/components/editor/ProseTextarea';

type RegressionConclusionsFieldProps = {
  value: string;
  onChange: (value: string) => void;
  onBlur: (value: string) => void;
};

/** «Выводы и рекомендации» under the regression case table of one task. */
export function RegressionConclusionsField({
  value,
  onChange,
  onBlur,
}: RegressionConclusionsFieldProps) {
  const handleBlur = (event: FocusEvent<HTMLTextAreaElement>) => {
    const current = event.currentTarget?.value ?? event.target?.value ?? '';
    onBlur(applyRussianTypography(current));
  };

  return (
    <ProseTextarea
      label="Выводы и рекомендации"
      value={value}
      onChange={(event) => {
        onChange(event.currentTarget?.value ?? event.target?.value ?? '');
      }}
      onBlur={handleBlur}
      minRows={4}
      autosize
      maxRows={16}
    />
  );
}
