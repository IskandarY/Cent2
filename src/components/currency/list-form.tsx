import createConfirmProvider from "../confirm";
import CurrencyListForm from "./list";

export const [CurrencyListProvider, showCurrencyList] = createConfirmProvider(
    CurrencyListForm,
    {
        dialogTitle: "Currency",
        dialogModalClose: true,
        contentClassName:
            "h-[85dvh] w-[calc(100vw-24px)] max-w-[500px] rounded-[24px] overflow-hidden",
    },
);
