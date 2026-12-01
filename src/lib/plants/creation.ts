export function getCreatedPlantHref(
  plantId: string,
  photo: "saved" | "failed" | null,
  reminderUnconfirmed: boolean,
) {
  const params = new URLSearchParams({ created: "1" });
  if (photo) params.set("photo", photo);
  if (reminderUnconfirmed) params.set("reminderSetup", "unconfirmed");
  return `/app/plants/${plantId}?${params}`;
}
