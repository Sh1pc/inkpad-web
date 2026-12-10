import { PAGE_WIDTH } from '../model/types';

/** A PDF page becomes a notebook page of the usual width and the same proportions. */
export const pdfPageSize = (width: number, height: number) => ({ width: PAGE_WIDTH, height: (PAGE_WIDTH * height) / width });
