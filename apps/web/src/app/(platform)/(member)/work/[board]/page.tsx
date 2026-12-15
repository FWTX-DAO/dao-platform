import { BoardPage } from "../_components/board-page";
export default async function Page({
  params,
}: {
  params: Promise<{ board: string }>;
}) {
  return <BoardPage slug={(await params).board} />;
}
