/** "Import": the ways of making several cards at once from something that already exists. */
import { TopMenu } from './NewFromTemplate';

export function ImportMenu({
  disabled,
  onImages,
  onPowerPoint,
  onPdf,
  onText,
}: {
  disabled: boolean;
  onImages: () => void;
  onPowerPoint: () => void;
  onPdf: () => void;
  onText: () => void;
}): React.JSX.Element {
  return (
    <TopMenu
      label="Import"
      disabled={disabled}
      items={[
        { name: 'Images…', about: 'PNG, JPG, GIF, WebP or SVG', pick: onImages },
        { name: 'PowerPoint…', about: '.pptx, one card per slide', pick: onPowerPoint },
        { name: 'PDF…', about: '.pdf, pages become cards', pick: onPdf },
        { name: 'Text…', about: 'Paste or type your text', pick: onText },
      ]}
    />
  );
}
