import { TableCell, TableHeader } from '@tiptap/extension-table';
import { cellColour } from '../lib/cell-colour.mjs';

const shaded = cell => cell.extend({
  addAttributes() {
    return { ...this.parent?.(), backgroundColor: {
      default: null,
      parseHTML: element => cellColour(element.getAttribute('data-cell-shading')) || cellColour(element.style.backgroundColor),
      renderHTML: attrs => {
        const colour = cellColour(attrs.backgroundColor);
        return colour ? { 'data-cell-shading': colour, style: 'background-color: ' + colour } : {};
      },
    } };
  },
});
export const BorgTableCell = shaded(TableCell);
export const BorgTableHeader = shaded(TableHeader);
