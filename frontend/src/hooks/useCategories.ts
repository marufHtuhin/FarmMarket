import { useQuery } from "@tanstack/react-query";
import { categoriesApi } from "../services/api";

/** v7.29: the live category list, shared by the category bar, hover
 *  dropdowns, marketplace filters, Landing rows and the product form.
 *  One query key, so the admin create mutation invalidates every
 *  surface at once and a new category appears everywhere. No retries
 *  — the bar must render its four built-ins even when the list call
 *  fails. */
export function useCategories() {
  return useQuery({ queryKey: ["categories"], queryFn: categoriesApi.list, retry: false });
}
