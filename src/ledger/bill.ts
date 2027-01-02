import type { Amount } from "./type";

export const amountToNumber = (v: Amount) => v / 10000;

export const numberToAmount = (v: number) => Number((v * 10000).toFixed(0));
