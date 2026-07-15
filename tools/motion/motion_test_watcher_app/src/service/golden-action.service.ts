import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { MotionGolden } from '../model/golden';
import { GoldensService } from './goldens.service';
import { GoldenStatus } from '../model/enums';
import { SnackbarService } from './snackbar.service';

@Injectable({ providedIn: 'root' })
export class GoldenActionService {
  constructor(
    private goldenService: GoldensService,
    private snackbarService: SnackbarService
  ) {}

  updateGolden(golden: MotionGolden): Observable<boolean> {
    golden.status = GoldenStatus.Updating;
    return this.goldenService.updateGolden(golden).pipe(
      map((result) => {
        if (result && result.status === 'PASSED_UPDATE') {
          golden.status = GoldenStatus.PassedUpdate;
          golden.error = undefined;
          this.snackbarService.showSuccess('Golden updated successfully!', 3000);
          return true;
        } else {
          golden.status = GoldenStatus.FailedUpdate;
          golden.error = result?.message || 'Update failed';
          this.snackbarService.showError(`Retry failed. Error: ${golden.error}`, 5000);
          return false;
        }
      }),
      catchError((err) => {
        console.error(err);
        golden.status = GoldenStatus.FailedUpdate;
        this.snackbarService.showError('Error updating golden. See console for details.', 5000);
        return of(false);
      })
    );
  }

  updateSelectedGoldens(goldens: MotionGolden[]): Observable<boolean> {
    if (goldens.length === 0) {
      this.snackbarService.showError('Please select at least one option!', 3000);
      return of(false);
    }

    const idsToUpdate = goldens.map((g) => g.id);
    goldens.forEach((g) => (g.status = GoldenStatus.Updating));

    return this.goldenService.updateSelectedGoldens(idsToUpdate).pipe(
      map((batchResult) => {
        if (!batchResult) {
          throw new Error('No result received');
        }

        const { results, passedCount, failedCount } = batchResult;

        // Update local state
        results.forEach((res) => {
          const golden = goldens.find((g) => g.id === res.id);
          if (golden) {
            if (res.status === 'PASSED_UPDATE') {
              golden.status = GoldenStatus.PassedUpdate;
              golden.error = undefined;
            } else {
              golden.status = GoldenStatus.FailedUpdate;
              golden.error = res.message;
            }
          }
        });

        const totalCount = passedCount + failedCount;
        if (failedCount > 0) {
          let message = `${passedCount} golden(s) updated successfully.`;
          message += ` ${failedCount} golden(s) failed to update.`;
          this.snackbarService.showError(message, 8000);
        } else {
          this.snackbarService.showSuccess(`${totalCount} golden(s) updated successfully!`, 3000);
        }
        return true;
      }),
      catchError((err) => {
        console.error('Error updating goldens:', err);
        goldens.forEach((g) => {
            // Only reset if still updating
            if (g.status === GoldenStatus.Updating) {
                g.status = GoldenStatus.Idle;
            }
        });
        this.snackbarService.showError('Error updating golden. See console for details.', 5000);
        return of(false);
      })
    );
  }
}
