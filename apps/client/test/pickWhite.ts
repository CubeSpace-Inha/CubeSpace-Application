import { fireEvent, screen } from "@testing-library/react";

export function pickWhite() {
  for (const name of ["칠할 색 고르기", "#FFFFFF", "선택"]) {
    fireEvent.click(screen.getByRole("button", { name }));
  }
}
