import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';
import { AppError } from '../model/error';

@Injectable({
  providedIn: 'root',
})
export class ErrorService {
  private errorSubject = new Subject<AppError>();

  error$ = this.errorSubject.asObservable();

  handleError(message: AppError) {
    this.errorSubject.next(message);
  }
}