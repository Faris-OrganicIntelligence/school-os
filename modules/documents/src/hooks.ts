import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useApi } from "@school-os/contract/react";

export function useDocuments() {
  const api = useApi();
  return useQuery(api.documents.list.queryOptions());
}
export function useMe() {
  const api = useApi();
  return useQuery(api.core.me.queryOptions());
}
function useRefresh() {
  const api = useApi();
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: api.documents.key() }),
      client.invalidateQueries({ queryKey: api.home.key() }),
    ]);
}
export function useCreateSlip() {
  const api = useApi();
  return useMutation(api.documents.create.mutationOptions({ onSettled: useRefresh() }));
}
export function useReviseSlip() {
  const api = useApi();
  return useMutation(api.documents.revise.mutationOptions({ onSettled: useRefresh() }));
}
export function useAnswerSlip() {
  const api = useApi();
  return useMutation(api.documents.answer.mutationOptions({ onSettled: useRefresh() }));
}
export function useRemind() {
  const api = useApi();
  return useMutation(api.documents.remind.mutationOptions());
}
export function useSetRules() {
  const api = useApi();
  return useMutation(api.documents.setRules.mutationOptions({ onSettled: useRefresh() }));
}
