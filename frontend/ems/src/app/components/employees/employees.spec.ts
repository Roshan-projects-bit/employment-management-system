
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  provideHttpClientTesting,
  HttpTestingController
} from '@angular/common/http/testing';

import { Employees } from './employees';

describe('Employees', () => {
  let component: Employees;
  let fixture: ComponentFixture<Employees>;
  let httpTestingController: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Employees],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    }).compileComponents();

    httpTestingController = TestBed.inject(HttpTestingController);

    fixture = TestBed.createComponent(Employees);
    component = fixture.componentInstance;

    fixture.detectChanges();

    // Mock the employees API response
    const employeesRequest = httpTestingController.expectOne(
      request =>
        request.url === 'http://localhost:8081/api/employees' &&
        request.method === 'GET'
    );

    expect(employeesRequest.request.params.get('page')).toBe('1');
    expect(employeesRequest.request.params.get('size')).toBe('5');

    employeesRequest.flush({
      content: [],
      totalElements: 0
    });

    // Mock the departments API response
    const departmentsRequest = httpTestingController.expectOne(
      request =>
        request.url === 'http://localhost:8081/api/departments' &&
        request.method === 'GET'
    );

    expect(departmentsRequest.request.params.get('page')).toBe('1');
    expect(departmentsRequest.request.params.get('size')).toBe('100');

    departmentsRequest.flush({
      content: [],
      totalElements: 0
    });
  });

  afterEach(() => {
    httpTestingController.verify();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
