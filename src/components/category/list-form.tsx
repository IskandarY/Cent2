import createConfirmProvider from "../confirm";
import CategoryList from "./list";

export const [CategoryListProvider, showCategoryList] = createConfirmProvider(
    CategoryList,
    {
        dialogTitle: "Category",
        dialogModalClose: true,
        contentClassName:
            "h-[85dvh] w-[calc(100vw-24px)] max-w-[500px] rounded-[24px] overflow-hidden",
    },
);
